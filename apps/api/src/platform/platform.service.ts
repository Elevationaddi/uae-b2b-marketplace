import { Inject, Injectable } from '@nestjs/common';
import { PLATFORM_SWITCHES, type PlatformSwitch } from '@app/contracts';
import { pausedSwitches, writeAudit, type PrismaClient, type User } from '@app/db';
import { StaffService } from '../admin/staff.service';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';
import type { AppEnv } from '@app/config';

/** Each API instance re-reads the switches at most this often; a change on this instance is immediate. */
export const SWITCH_CACHE_MS = 3_000;

/**
 * Phase 9B emergency controls (kill switches). The database is the source of truth so every API
 * instance and the worker see the same state; a short in-process cache keeps the per-request cost
 * negligible. A paused function answers 503 with `platform.paused.<KEY>`.
 */
@Injectable()
export class PlatformService {
  private cache: { at: number; paused: Set<PlatformSwitch> } | null = null;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly staff: StaffService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async paused(): Promise<Set<PlatformSwitch>> {
    if (this.cache && Date.now() - this.cache.at < SWITCH_CACHE_MS) return this.cache.paused;
    const paused = (await pausedSwitches(this.prisma)) as Set<PlatformSwitch>;
    this.cache = { at: Date.now(), paused };
    return paused;
  }

  async isPaused(key: PlatformSwitch): Promise<boolean> {
    return (await this.paused()).has(key);
  }

  /** Refuse the request when the function is paused. */
  async assertOpen(key: PlatformSwitch): Promise<void> {
    if (await this.isPaused(key))
      throw new ApiError('SERVICE_UNAVAILABLE', `platform.paused.${key}`);
  }

  async status() {
    const paused = await this.paused();
    return {
      paused: PLATFORM_SWITCHES.filter((k) => paused.has(k)),
      trading_mode: this.env.TRADING_MODE,
    };
  }

  async list() {
    const rows = await this.prisma.platformSwitch.findMany({
      include: { changedBy: { select: { email: true } } },
    });
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return PLATFORM_SWITCHES.map((key) => {
      const r = byKey.get(key);
      return {
        key,
        paused: r?.paused ?? false,
        reason: r?.reason ?? null,
        changed_by: r?.changedBy?.email ?? null,
        changed_at: r?.changedAt?.toISOString() ?? null,
      };
    });
  }

  async change(
    admin: User,
    key: string,
    b: { paused: boolean; reason: string; totp_code: string },
    meta: RequestMeta,
  ) {
    if (!(PLATFORM_SWITCHES as readonly string[]).includes(key))
      throw new ApiError('NOT_FOUND', 'common.not_found');
    const k = key as PlatformSwitch;
    await this.staff.stepUp(admin, b.totp_code, `platform.${b.paused ? 'pause' : 'resume'}`, meta);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO platform_switches (key) VALUES (${k}) ON CONFLICT (key) DO NOTHING`;
      const [row] = await tx.$queryRaw<
        { paused: boolean }[]
      >`SELECT paused FROM platform_switches WHERE key = ${k} FOR UPDATE`;
      if (row!.paused === b.paused) throw new ApiError('CONFLICT', 'platform.already_in_state');
      const now = new Date();
      await tx.platformSwitch.update({
        where: { key: k },
        data: { paused: b.paused, reason: b.reason, changedById: admin.id, changedAt: now },
      });
      await writeAudit(tx, {
        actorId: admin.id,
        actorType: 'admin',
        action: b.paused ? 'platform.switch_paused' : 'platform.switch_resumed',
        resourceType: 'platform_switch',
        resourceId: k,
        reason: b.reason,
        details: { switch: k },
        requestId: meta.requestId,
        ip: meta.ip,
      });
    });
    this.cache = null;
    return (await this.list()).find((s) => s.key === k)!;
  }
}
