import { Inject, Injectable } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  OPERATIONAL_SETTINGS,
  OPERATIONAL_SETTING_KEYS,
  OPERATIONS_LIMITS,
  type OperationalSettingKey,
} from '@app/contracts';
import { SUPPORT_AUTO_CLOSE_DAYS, writeAudit, type PrismaClient, type User } from '@app/db';
import { StaffService } from '../admin/staff.service';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';
import { SWITCH_CACHE_MS } from './platform.service';

/**
 * Phase 9B operational settings: bounded limits staff can tune with a reason and a fresh TOTP code.
 * Values apply to new work only; anything already created keeps its own deadline.
 */
@Injectable()
export class OperationalSettingsService {
  private cache: { at: number; values: Map<string, number> } | null = null;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly staff: StaffService,
  ) {}

  defaultValue(key: OperationalSettingKey): number {
    switch (key) {
      case 'SUPPORT_OPEN_TICKETS_DEFAULT':
        return OPERATIONS_LIMITS.openTicketsPerCompany;
      case 'SUPPORT_AUTO_CLOSE_DAYS':
        return SUPPORT_AUTO_CLOSE_DAYS;
      case 'QUOTE_PAYMENT_WINDOW_HOURS':
        return this.env.QUOTE_PAYMENT_WINDOW_HOURS;
      case 'RESERVATION_MINUTES':
        return this.env.RESERVATION_MINUTES;
    }
  }

  async get(key: OperationalSettingKey): Promise<number> {
    if (!this.cache || Date.now() - this.cache.at >= SWITCH_CACHE_MS) {
      const rows = await this.prisma.operationalSetting.findMany({
        select: { key: true, value: true },
      });
      this.cache = { at: Date.now(), values: new Map(rows.map((r) => [r.key, r.value])) };
    }
    return this.cache.values.get(key) ?? this.defaultValue(key);
  }

  async list() {
    const rows = await this.prisma.operationalSetting.findMany({
      include: { changedBy: { select: { email: true } } },
    });
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return OPERATIONAL_SETTING_KEYS.map((key) => {
      const r = byKey.get(key);
      const def = OPERATIONAL_SETTINGS[key];
      return {
        key,
        value: r?.value ?? this.defaultValue(key),
        default_value: this.defaultValue(key),
        min: def.min,
        max: def.max,
        unit: def.unit,
        reason: r?.reason ?? null,
        changed_by: r?.changedBy.email ?? null,
        changed_at: r?.changedAt.toISOString() ?? null,
      };
    });
  }

  async change(
    admin: User,
    key: string,
    b: { value: number; reason: string; totp_code: string },
    meta: RequestMeta,
  ) {
    if (!(OPERATIONAL_SETTING_KEYS as string[]).includes(key))
      throw new ApiError('NOT_FOUND', 'common.not_found');
    const k = key as OperationalSettingKey;
    const def = OPERATIONAL_SETTINGS[k];
    if (b.value < def.min)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { value: 'min' });
    if (b.value > def.max)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { value: 'max' });
    await this.staff.stepUp(admin, b.totp_code, 'settings.change', meta);
    await this.prisma.$transaction(async (tx) => {
      const [prev] = await tx.$queryRaw<
        { value: number }[]
      >`SELECT value FROM operational_settings WHERE key = ${k} FOR UPDATE`;
      const previous = prev?.value ?? this.defaultValue(k);
      if (previous === b.value) throw new ApiError('CONFLICT', 'settings.unchanged');
      const now = new Date();
      await tx.operationalSetting.upsert({
        where: { key: k },
        create: { key: k, value: b.value, reason: b.reason, changedById: admin.id, changedAt: now },
        update: { value: b.value, reason: b.reason, changedById: admin.id, changedAt: now },
      });
      await writeAudit(tx, {
        actorId: admin.id,
        actorType: 'admin',
        action: 'settings.changed',
        resourceType: 'operational_setting',
        resourceId: k,
        reason: b.reason,
        details: { previous, value: b.value, unit: def.unit },
        requestId: meta.requestId,
        ip: meta.ip,
      });
    });
    this.cache = null;
    return (await this.list()).find((s) => s.key === k)!;
  }
}
