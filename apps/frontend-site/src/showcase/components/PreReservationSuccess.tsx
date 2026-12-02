// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../../i18n/messages';
import { Icon } from './Icon';
import { WhatsAppAlt } from './WhatsAppAlt';

type PreReservationSuccessProps = { readonly code: string; readonly title: string | undefined; readonly onClose: () => void };

export function PreReservationSuccess({ code, title, onClose }: PreReservationSuccessProps): ReactNode {
  return (
    <div className="success-panel" role="status">
      <svg className="success-check" viewBox="0 0 52 52" aria-hidden="true">
        <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
        <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
      </svg>
      <h3 tabIndex={-1}>{t('reservation.common.received')}</h3>
      <p className="success-code"><Icon name="receipt" /><span>{t('reservation.common.code')} <strong>{code}</strong></span></p>
      <p className="portal-note">
        <Icon name="message" />
        <span>
          {title === undefined ? t('reservation.preReservation.sent') : t('reservation.preReservation.sentFor', { title })}
        </span>
      </p>
      <div className="checkout-actions">
        <Link className="btn btn-primary" to="/conta" onClick={onClose}><Icon name="user" /><span>{t('reservation.common.trackInAccount')}</span></Link>
        <button type="button" className="btn btn-ghost" onClick={onClose}><Icon name="check" /><span>{t('reservation.common.done')}</span></button>
        <WhatsAppAlt />
      </div>
    </div>
  );
}
