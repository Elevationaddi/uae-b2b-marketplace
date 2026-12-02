import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../common/api-error';
import { PlatformService } from './platform.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Never paused: staff tools, provider webhooks, the sandbox provider stand-in and health checks. */
const NEVER_PAUSED = /^\/api\/v1\/(admin|payments\/webhooks|sandbox\/psp|health)(\/|$)/;

/**
 * Company-user actions that stay available in maintenance mode: signing in and out, password
 * reset and change, and ending sessions, so people can always secure their accounts.
 */
const MAINTENANCE_ALLOWED =
  /^\/api\/v1\/(auth\/(login|logout|password-reset\/(request|confirm))|me\/password|me\/sessions(\/[^/]+|\/revoke-others)?)$/;

/**
 * Phase 9B emergency controls that apply across many routes: MAINTENANCE refuses every change by
 * company users, and UPLOADS refuses every file upload (multipart request). Reads continue.
 */
@Injectable()
export class PlatformMiddleware implements NestMiddleware {
  constructor(private readonly platform: PlatformService) {}

  use(req: Request, _res: Response, next: NextFunction): void {
    if (SAFE_METHODS.has(req.method)) return next();
    const path = req.originalUrl.split('?')[0] ?? '';
    if (NEVER_PAUSED.test(path)) return next();
    void this.platform.paused().then(
      (paused) => {
        if (paused.has('MAINTENANCE') && !MAINTENANCE_ALLOWED.test(path))
          return next(new ApiError('SERVICE_UNAVAILABLE', 'platform.paused.MAINTENANCE'));
        const type = req.headers['content-type'] ?? '';
        if (paused.has('UPLOADS') && type.toLowerCase().startsWith('multipart/'))
          return next(new ApiError('SERVICE_UNAVAILABLE', 'platform.paused.UPLOADS'));
        next();
      },
      (err: unknown) => next(err),
    );
  }
}
