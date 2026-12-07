// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { browserNoticeState, enableBrowserNotices, subscribeToPush, type BrowserNoticeState } from '../../lib/browserNotice';
import type { LiveChange } from '../../lib/guestLiveChanges';
import { Icon } from './Icon';

type LiveNoticesProps = { readonly changes: readonly LiveChange[]; readonly onDismiss: (change: LiveChange) => void };

export function describeLiveChange(change: LiveChange): string {
  const status = change.kind === 'reservation' ? t(`showcase.stays.status.${change.status}`) : t(`showcase.stays.orders.status.${change.status}`);
  return t(change.kind === 'reservation' ? 'showcase.stays.live.reservation' : 'showcase.stays.live.order', { code: change.code, status });
}

// What changed while the guest was here (the team confirmed, an order was delivered), announced to screen readers, plus the opt-in to browser notices.
export function LiveNotices({ changes, onDismiss }: LiveNoticesProps): ReactNode {
  const [noticeState, setNoticeState] = useState<BrowserNoticeState>(browserNoticeState);
  // Notices turned on earlier: keep this browser's push subscription known to the server (it changes when the browser renews it).
  useEffect(() => {
    if (noticeState === 'on') void subscribeToPush();
  }, [noticeState]);
  return (
    <div className="live-notices">
      <ul className="live-notice-list" aria-live="polite">
        {changes.map((change) => (
          <li key={`${change.kind}:${change.code}:${change.status}`} className="live-notice">
            <Icon name="check-circle" /><span>{describeLiveChange(change)}</span>
            <button type="button" className="icon-button" aria-label={t('showcase.stays.live.dismiss')} onClick={() => onDismiss(change)}><Icon name="x" /></button>
          </li>
        ))}
      </ul>
      {noticeState === 'off' && (
        <button type="button" className="stay-action live-notify" onClick={() => void enableBrowserNotices().then(setNoticeState)}><Icon name="bell" /><span>{t('showcase.stays.live.notifyOn')}</span></button>
      )}
      {noticeState === 'on' && <p className="stay-hint live-muted"><Icon name="bell" />{t('showcase.stays.live.notifyOff')}</p>}
      {noticeState === 'blocked' && <p className="stay-hint live-muted"><Icon name="bell" />{t('showcase.stays.live.notifyBlocked')}</p>}
    </div>
  );
}
