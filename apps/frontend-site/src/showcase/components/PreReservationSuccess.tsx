// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, Suspense, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { formatCurrencyCents } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { useCompanyTimeZone } from '../../context/useCompanyTimeZone';
import { formatDate } from '../../lib/format';
import { formatHoldDeadline } from '../../lib/holdDeadline';
import { journeyInputOfPayment } from '../../lib/reservationJourney';
import type { GuestPayment, ReservationHold } from '../../api/types';
import { usePaymentWatch } from '../../hooks/usePaymentWatch';
import { Icon } from './Icon';
import { BoletoCpfForm } from './BoletoCpfForm';
import { PaymentMethodSwitch } from './PaymentMethodSwitch';
import { PaymentSwitchSkeleton } from './PaymentSwitchSkeleton';
import { PaymentStepBoundary } from './PaymentStepBoundary';
import { paymentStepOf } from '../paymentStep';
import { ReservationJourney } from './ReservationJourney';
import { WhatsAppAlt } from './WhatsAppAlt';
import { PASSWORD_SETUP_QUERY } from '../../lib/claimToken';

type PreReservationSuccessProps = { readonly code: string; readonly title: string | undefined; readonly hold?: ReservationHold | undefined; readonly payment?: GuestPayment | undefined; readonly statusToken?: string | undefined; readonly isGuestSignedIn?: boolean; readonly isDiscountMissing?: boolean; readonly onClose: () => void };

// The payments component (and its styles) is fetched only when a company that charges its holds sends a payment.
const PaymentStep = lazy(async () => ({ default: (await import('./PaymentStep')).PaymentStep }));

// Eight small sparks leave the check once, in a ring: pure CSS, no library.
const CONFETTI_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

export function PreReservationSuccess({ code, title, hold, payment, statusToken, isGuestSignedIn = false, isDiscountMissing = false, onClose }: PreReservationSuccessProps): ReactNode {
  // A signed-in guest has no CPF on the form: a boleto the hold could not issue is asked for here (CPF and address, never stored) and issued through the guest's own route.
  const [issuedPayment, setIssuedPayment] = useState<GuestPayment | undefined>(undefined);
  // The form that took the payment tells us right away (before the notice from the gateway reaches the server): from then on nothing here is about paying any more.
  const [isPaidHere, setIsPaidHere] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [changedMethod, setChangedMethod] = useState<ReservationHold['paymentMethod'] | undefined>(undefined);
  const shownPayment = issuedPayment ?? payment;
  const shownMethod = changedMethod ?? hold?.paymentMethod;
  const isBoletoAsked = isGuestSignedIn && paymentStepOf(shownPayment, shownMethod).kind === 'boletoLater';
  const timeZone = useCompanyTimeZone();
  const deadline = formatHoldDeadline({ expiresAt: hold?.expiresAt, timeZone });
  const { outcome: watch, status: settledStatus } = usePaymentWatch({ code, token: statusToken, isActive: payment !== undefined });
  const isPaid = watch === 'paid' || isPaidHere;
  const isConfirmed = isPaid && settledStatus === 'confirmed';
  // The charge is still open: nothing here may read as finished until the payment is confirmed.
  const isAwaitingPayment = payment !== undefined && watch === 'waiting' && !isPaidHere;
  const balanceCents = hold?.balanceCents ?? 0;
  // Paid: only the settled words, never the hold's deadline or the wait for the money.
  const paidText = !isPaid ? undefined : !isConfirmed ? t('reservation.paymentWatch.clearingText')
    : balanceCents > 0 && hold !== undefined ? `${t('reservation.paymentWatch.paidText')} ${hold.balanceDueOn === null ? t('reservation.paymentWatch.paidBalance', { balance: formatCurrencyCents(balanceCents) }) : t('reservation.paymentWatch.paidBalanceDue', { balance: formatCurrencyCents(balanceCents), date: formatDate(hold.balanceDueOn) })}`
    : t(hold !== undefined && balanceCents === 0 ? 'reservation.paymentWatch.paidTextFull' : 'reservation.paymentWatch.paidText');
  return (
    <div className={isPaid ? 'success-panel is-paid' : 'success-panel'} role="status">
      {isAwaitingPayment ? null : <div className={isPaid ? 'success-burst is-celebrating' : 'success-burst'} aria-hidden="true">
        <svg className="success-check" viewBox="0 0 52 52">
          <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
          <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
        </svg>
        {isPaid ? CONFETTI_ANGLES.map((angle, index) => <span key={angle} className="success-spark" style={{ '--spark-angle': `${angle}deg`, '--spark-index': index } as CSSProperties} />) : null}
      </div>}
      <h3 tabIndex={-1}>{isPaid ? t('reservation.paymentWatch.paidTitle') : t('reservation.common.received')}</h3>
      <p className="success-code"><Icon name="receipt" /><span>{t('reservation.common.code')} <strong>{code}</strong></span></p>
      {isSwitching && watch === 'waiting' && !isPaid && <PaymentSwitchSkeleton />}
      {!isSwitching && isBoletoAsked && watch === 'waiting' && !isPaid && <BoletoCpfForm code={code} onIssued={setIssuedPayment} />}
      {!isSwitching && shownPayment !== undefined && watch === 'waiting' && !isPaid && !isBoletoAsked && <PaymentStepBoundary><Suspense fallback={<PaymentSwitchSkeleton />}><div className="reveal-in" key={shownMethod}><PaymentStep key={shownMethod} payment={shownPayment} method={shownMethod} onPaid={() => setIsPaidHere(true)} payer={statusToken === undefined ? undefined : { mode: 'token', code, token: statusToken }} /></div></Suspense></PaymentStepBoundary>}
      {isGuestSignedIn && shownPayment !== undefined && watch === 'waiting' && !isPaid && <PaymentMethodSwitch code={code} method={shownMethod} onBusyChange={setIsSwitching} canRegenerate={paymentStepOf(shownPayment, shownMethod).kind === 'hidden'} onChanged={({ method, payment: changed }) => { setChangedMethod(method); setIssuedPayment(changed); }} />}
      {isPaid ? null : <p className="portal-note">
        <Icon name="message" />
        <span>
          {hold === undefined || deadline === undefined
            ? (title === undefined ? t('reservation.preReservation.sent') : t('reservation.preReservation.sentFor', { title }))
            : hold.balanceCents === 0 ? t('reservation.preReservation.heldFull', { deadline, total: formatCurrencyCents(hold.totalCents) })
            : t('reservation.preReservation.held', { deadline, deposit: formatCurrencyCents(hold.depositCents), total: formatCurrencyCents(hold.totalCents) })}
        </span>
      </p>}
      {paidText === undefined ? null : <p className="portal-note" role="status"><Icon name="check" /><span>{paidText}</span></p>}
      {watch === 'expired' ? <p className="portal-note is-refused" role="status"><Icon name="message" /><span>{t('reservation.paymentWatch.expiredText')}</span></p> : null}
      <ReservationJourney {...(isPaid && hold !== undefined ? { status: isConfirmed ? 'confirmed' as const : 'payment_confirming' as const, isPrepaid: true, paymentOutcome: 'received' as const } : journeyInputOfPayment({ hold: hold !== undefined, payment }))} paymentMethod={hold?.paymentMethod} deadline={isPaid ? undefined : deadline} />
      {isDiscountMissing && <p className="portal-note"><Icon name="message" /><span>{t('reservation.preReservation.discountNotApplied')}</span></p>}
      {isAwaitingPayment
        ? null
        : isPaid
          // Paid: a single way forward, no payment words left on the screen.
          ? <div className="checkout-actions">
            <Link className="btn btn-primary" to={isGuestSignedIn ? `/conta?reserva=${encodeURIComponent(code)}` : `/conta?reserva=${encodeURIComponent(code)}&${PASSWORD_SETUP_QUERY}`} onClick={onClose}><Icon name="user" /><span>{t(isGuestSignedIn ? 'reservation.common.viewInAccount' : 'reservation.common.createPassword')}</span></Link>
          </div>
          : <div className="checkout-actions">
            <Link className="btn btn-primary" to={`/conta?reserva=${encodeURIComponent(code)}`} onClick={onClose}><Icon name="user" /><span>{t('reservation.common.trackInAccount')}</span></Link>
            <button type="button" className="btn btn-ghost" onClick={onClose}><Icon name="check" /><span>{t('reservation.common.done')}</span></button>
            <WhatsAppAlt />
          </div>}
    </div>
  );
}
