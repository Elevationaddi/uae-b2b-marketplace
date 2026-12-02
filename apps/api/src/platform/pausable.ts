import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PlatformSwitch } from '@app/contracts';
import { PlatformService } from './platform.service';

const PAUSABLE = 'platform:pausable';

/** Marks a route as refused (503 `platform.paused.<KEY>`) while that emergency control is on. */
export const Pausable = (key: PlatformSwitch) => SetMetadata(PAUSABLE, key);

/** Global guard: routes without @Pausable are unaffected. */
@Injectable()
export class PausableGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly platform: PlatformService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const key = this.reflector.get<PlatformSwitch | undefined>(PAUSABLE, ctx.getHandler());
    if (key) await this.platform.assertOpen(key);
    return true;
  }
}
