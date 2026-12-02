'use client';
import { PLATFORM_SWITCHES, type PlatformSwitch } from '@app/contracts';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useT } from '@/components/app-context';
import type { MessageKey } from '@/i18n/messages';
import { api } from '@/lib/client';

/**
 * Phase 9B: tells company users and visitors which functions an emergency control has paused, so a
 * refusal is explained before they try. Not shown on the admin portal, which has its own screen.
 */
export function PlatformNotice() {
  const t = useT();
  const pathname = usePathname() ?? '';
  const isAdmin = /^\/[a-z]{2}\/admin(\/|$)/.test(pathname);
  const [paused, setPaused] = useState<PlatformSwitch[]>([]);

  useEffect(() => {
    if (isAdmin) return;
    let live = true;
    void api<{ paused: PlatformSwitch[] }>('/platform/status').then((r) => {
      if (live && r.ok) setPaused(PLATFORM_SWITCHES.filter((k) => r.data.paused.includes(k)));
    });
    return () => {
      live = false;
    };
  }, [isAdmin]);

  if (isAdmin || paused.length === 0) return null;
  return (
    <div className="platform-notice" role="status" data-testid="platform-notice">
      {paused.includes('MAINTENANCE') ? (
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
