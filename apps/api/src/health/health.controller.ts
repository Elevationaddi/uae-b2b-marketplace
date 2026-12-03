import { Controller, Get, Headers, HttpStatus, Inject, Res } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import type { Liveness, Readiness } from '@app/contracts';
import { evaluateHealth, pingDatabase, type PrismaClient } from '@app/db';
import type { Response } from 'express';
import { ApiError } from '../common/api-error';
import { safeEqual } from '../common/crypto';
import { KvStore } from '../common/kv-store';
import { APP_ENV, PRISMA } from '../infra/tokens';
import { API_VERSION } from '../version';

const CHECK_TIMEOUT_MS = 2_000;

async function timed(
  probe: () => Promise<unknown>,
): Promise<{ status: 'up' | 'down'; latency_ms: number }> {
  const started = process.hrtime.bigint();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
      }),
    ]);
    return { status: 'up', latency_ms: Number((process.hrtime.bigint() - started) / 1_000_000n) };
  } catch {
    return { status: 'down', latency_ms: Number((process.hrtime.bigint() - started) / 1_000_000n) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

@Controller('health')
export class HealthController {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly kv: KvStore,
  ) {}

  /** Liveness: the process is up. Does not touch dependencies. */
  @Get()
  live(): { data: Liveness; meta: { next_cursor: null } } {
    return {
      data: { status: 'ok', service: 'api', version: API_VERSION, time: new Date().toISOString() },
      meta: { next_cursor: null },
    };
  }

  /** Readiness: PostgreSQL and the rate-limit store (Redis or PostgreSQL) reachable. 503 when any dependency is down. */
  @Get('ready')
  async ready(
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ data: Readiness; meta: { next_cursor: null } }> {
    const [database, redis] = await Promise.all([
      timed(() => pingDatabase(this.prisma)),
      // Redis, or the PostgreSQL rate-limit table when no Redis is configured.
      timed(() => this.kv.ping()),
    ]);
    const ok = database.status === 'up' && redis.status === 'up';
    res.status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return {
      data: {
        status: ok ? 'ready' : 'not_ready',
        service: 'api',
        checks: { database, redis },
        sandbox: this.env.sandbox,
        trading_enabled: this.env.TRADING_ENABLED,
        time: new Date().toISOString(),
      },
      meta: { next_cursor: null },
    };
  }

  /**
   * Phase 9K: for a monitor outside the application (GitHub Actions, docs/operations/monitoring.md).
   * 200 when the database answers and no CRITICAL health finding is live (for example the
   * scheduler heartbeat being overdue); 503 otherwise, naming only the failing areas. Needs the
   * `X-Monitor-Token` header; without MONITOR_TOKEN configured it does not exist (404).
   */
  @Get('monitor')
  async monitor(
    @Headers('x-monitor-token') token: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ data: { status: 'ok' | 'alert'; failing: string[]; time: string } }> {
    if (!this.env.MONITOR_TOKEN || !token || !safeEqual(token, this.env.MONITOR_TOKEN))
      throw new ApiError('NOT_FOUND', 'common.not_found');
    const failing: string[] = [];
    const database = await timed(() => pingDatabase(this.prisma));
    if (database.status !== 'up') failing.push('database');
    else {
      try {
        const findings = await evaluateHealth(this.prisma);
        for (const f of findings)
          if (f.severity === 'CRITICAL' && !failing.includes(f.check)) failing.push(f.check);
      } catch {
        failing.push('health_checks');
      }
    }
    res.status(failing.length ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.OK);
    return {
      data: { status: failing.length ? 'alert' : 'ok', failing, time: new Date().toISOString() },
    };
  }
}
