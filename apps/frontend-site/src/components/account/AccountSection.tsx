// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from '../../showcase/components/Icon';
import type { AccountError } from '../../lib/accountSelfService';

// `isBadgeOutsideHeading` keeps a state pill out of the heading, so the heading's accessible name is just the title.
export function AccountSection({ icon, title, badge, isBadgeOutsideHeading = false, children }: { readonly icon: string; readonly title: string; readonly badge?: ReactNode; readonly isBadgeOutsideHeading?: boolean; readonly children: ReactNode }): ReactNode {
  return (
    <section className="account-section" aria-label={title}>
      {isBadgeOutsideHeading ? <div className="account-section-head"><h3><Icon name={icon} />{title}</h3>{badge}</div> : <h3><Icon name={icon} />{title}{badge}</h3>}
      {children}
    </section>
  );
}

export function StatusPill({ isOk, okText, pendingText }: { readonly isOk: boolean; readonly okText: string; readonly pendingText: string }): ReactNode {
  return <span className={isOk ? 'status-pill is-ok' : 'status-pill is-pending'}><Icon name={isOk ? 'check-circle' : 'clock'} />{isOk ? okText : pendingText}</span>;
}

export function FormFeedback({ error, successText, isDone }: { readonly error: AccountError | undefined; readonly successText: string; readonly isDone: boolean }): ReactNode {
  if (error?.field === 'general') return <p className="empty-note" role="alert"><Icon name="x-circle" />{error.message}</p>;
  if (isDone) return <p className="empty-note is-success" role="status"><Icon name="check-circle" />{successText}</p>;
  return null;
}
