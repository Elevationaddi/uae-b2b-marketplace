'use client';
import { PLATFORM_SWITCHES, type PlatformSwitch } from '@app/contracts';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useT } from '@/components/app-context';
import type { MessageKey } from '@/i18n/messages';
import { api } from '@/lib/client';

type Status = { paused: PlatformSwitch[]; trading_mode: 'marketplace' | 'sourcing_only' };
let statusRequest: Promise<Status | null> | null = null;
/** One status request per page load, shared by the notice and screens that adapt to the mode. */
function loadStatus(): Promise<Status | null> {
  statusRequest ??= api<Status>('/platform/status').then((r) => (r.ok ? r.data : null));
  return statusRequest;
}

/** Founder Phase 9 section 15: true while the platform runs as a sourcing pilot. */
export function useSourcingOnly(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void loadStatus().then((s) => {
      if (live) setOn(s?.trading_mode === 'sourcing_only');
    });
    return () => {
      live = false;
    };
  }, []);
  return on;
}

/**
 * Phase 9B: tells company users and visitors which functions an emergency control has paused, so a
 * refusal is explained before they try. Not shown on the admin portal, which has its own screen.
 */
export function PlatformNotice() {
  const t = useT();
  const pathname = usePathname() ?? '';
  const isAdmin = /^\/[a-z]{2}\/admin(\/|$)/.test(pathname);
  const [paused, setPaused] = useState<PlatformSwitch[]>([]);
  const [sourcing, setSourcing] = useState(false);

  useEffect(() => {
    if (isAdmin) return;
    let live = true;
    void loadStatus().then((s) => {
      if (!live || !s) return;
      setPaused(PLATFORM_SWITCHES.filter((k) => s.paused.includes(k)));
      setSourcing(s.trading_mode === 'sourcing_only');
    });
    return () => {
      live = false;
    };
  }, [isAdmin]);

  if (isAdmin || (paused.length === 0 && !sourcing)) return null;
  return (
    <div className="platform-notice" role="status" data-testid="platform-notice">
      {sourcing ? <p data-testid="sourcing-notice">{t('sourcing.notice')}</p> : null}
      {paused.length === 0 ? null : paused.includes('MAINTENANCE') ? (
        <p>{t('platform.notice_maintenance')}</p>
      ) : (
        <p>
          {t('platform.notice_paused')}{' '}
          {paused.map((k) => t(`platform.switch.${k}` as MessageKey)).join(', ')}
        </p>
      )}
    </div>
  );
}
