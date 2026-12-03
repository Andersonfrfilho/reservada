// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, Suspense, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { formatCurrencyCents, formatDateValue } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import type { GuestPayment, ReservationHold } from '../../api/types';
import { Icon } from './Icon';
import { PaymentStepBoundary } from './PaymentStepBoundary';
import { ReservationJourney } from './ReservationJourney';
import { WhatsAppAlt } from './WhatsAppAlt';

type PreReservationSuccessProps = { readonly code: string; readonly title: string | undefined; readonly hold?: ReservationHold | undefined; readonly payment?: GuestPayment | undefined; readonly isDiscountMissing?: boolean; readonly onClose: () => void };

// The payments component (and its styles) is fetched only when a company that charges its holds sends a payment.
const PaymentStep = lazy(async () => ({ default: (await import('./PaymentStep')).PaymentStep }));

const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';

export function PreReservationSuccess({ code, title, hold, payment, isDiscountMissing = false, onClose }: PreReservationSuccessProps): ReactNode {
  const deadline = hold?.expiresAt == null ? undefined : formatDateValue(new Date(hold.expiresAt), { timeZone: BUSINESS_TIME_ZONE, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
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
          {hold === undefined || deadline === undefined
            ? (title === undefined ? t('reservation.preReservation.sent') : t('reservation.preReservation.sentFor', { title }))
            : t('reservation.preReservation.held', { deadline, deposit: formatCurrencyCents(hold.depositCents), total: formatCurrencyCents(hold.totalCents) })}
        </span>
      </p>
      <ReservationJourney status={hold === undefined ? 'pending' : 'awaiting_payment'} isPrepaid={hold !== undefined} paymentMethod={hold?.paymentMethod} deadline={deadline} />
      {isDiscountMissing && <p className="portal-note"><Icon name="message" /><span>{t('reservation.preReservation.discountNotApplied')}</span></p>}
      {payment !== undefined && <PaymentStepBoundary><Suspense fallback={null}><PaymentStep payment={payment} method={hold?.paymentMethod} /></Suspense></PaymentStepBoundary>}
      <div className="checkout-actions">
        <Link className="btn btn-primary" to="/conta" onClick={onClose}><Icon name="user" /><span>{t('reservation.common.trackInAccount')}</span></Link>
        <button type="button" className="btn btn-ghost" onClick={onClose}><Icon name="check" /><span>{t('reservation.common.done')}</span></button>
        <WhatsAppAlt />
      </div>
    </div>
  );
}
