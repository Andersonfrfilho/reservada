// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestPayment, GuestReservation } from '../../api/types';
import { formatCurrencyCents } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { paymentStepOf } from '../paymentStep';
import { Icon } from './Icon';
import { BoletoCpfForm } from './BoletoCpfForm';
import { PaymentMethodSwitch } from './PaymentMethodSwitch';
import { PaymentSwitchSkeleton } from './PaymentSwitchSkeleton';
import { PaymentStepBoundary } from './PaymentStepBoundary';

const PaymentStep = lazy(async () => ({ default: (await import('./PaymentStep')).PaymentStep }));

type StayPaymentProps = { readonly stay: GuestReservation; readonly onPaid?: (() => void) | undefined };

// In the guest area, under a prepaid reservation: what is left to pay (the deposit of a hold, or the balance of a confirmed stay), read only when the guest opens it.
export function StayPayment({ stay, onPaid }: StayPaymentProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const [payment, setPayment] = useState<GuestPayment | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [reloadCount, setReloadCount] = useState(0);
  const [changedMethod, setChangedMethod] = useState<'pix' | 'card' | 'boleto' | undefined>(undefined);
  const method = changedMethod ?? stay.paymentMethod ?? undefined;
  const panelId = `stay-payment-${stay.code}`;

  useEffect(() => {
    if (!isOpen) return undefined;
    let isActive = true;
    setError(undefined);
    publicApi.fetchReservationPayment(stay.code)
      .then((found) => { if (isActive) setPayment(found); })
      .catch((failure: unknown) => { if (isActive) setError(describeError(failure)); });
    return () => { isActive = false; };
  }, [isOpen, stay.code, reloadCount]);

  // Right after the card is approved the panel would keep "waiting" and the switch buttons until the next poll: read the payment again now and the list once the webhook has had a moment.
  const [isSwitching, setIsSwitching] = useState(false);
  const handlePaid = (): void => {
    setReloadCount((count) => count + 1);
    onPaid?.();
    window.setTimeout(() => { setReloadCount((count) => count + 1); onPaid?.(); }, 3000);
  };

  // A boleto that the hold could not issue (no CPF kept): the guest types the CPF here instead of the "wait" note.
  const isBoletoWaiting = payment !== undefined && paymentStepOf(payment, method).kind === 'boletoLater';
  const isNothingToShow = payment !== undefined && paymentStepOf(payment, method).kind === 'hidden' && payment.securityDeposit?.status !== 'pending';
  // Awaiting payment with no charge to pay: never "nothing to pay", the guest is offered to make the payment again.
  const isPaymentMissing = isNothingToShow && stay.status === 'awaiting_payment';
  const paidCharge = payment?.state === 'paid' ? payment.charges.find((charge) => charge.status === 'approved') : undefined;
  const isNothingDue = isNothingToShow && !isPaymentMissing && paidCharge === undefined;
  return (
    <div className="stay-payment">
      <button type="button" className="stay-action" aria-expanded={isOpen} aria-controls={panelId} onClick={() => setIsOpen((open) => !open)}>
        <Icon name="receipt" /><span>{t('showcase.stays.payment.pay')}</span>
      </button>
      {isOpen && (
        <section id={panelId} className="stay-payment-panel" aria-label={t('showcase.stays.payment.payTitle')}>
          {error !== undefined && <p className="portal-note" role="alert">{error}</p>}
          {isSwitching ? <PaymentSwitchSkeleton /> : (
            <>
          {isPaymentMissing && <p className="portal-note" role="status">{t('showcase.stays.payment.paymentMissing')}</p>}
          {paidCharge !== undefined && <p className="portal-note" role="status"><Icon name="check" /><span>{t('showcase.stays.payment.paid', { amount: formatCurrencyCents(paidCharge.amountCents) })}</span></p>}
          {isNothingDue && <p className="portal-note" role="status">{t('showcase.stays.payment.nothingDue')}</p>}
          {isBoletoWaiting && <BoletoCpfForm code={stay.code} onIssued={setPayment} />}
          {payment !== undefined && !isNothingToShow && !isBoletoWaiting && (
            <PaymentStepBoundary><Suspense fallback={<PaymentSwitchSkeleton />}><div className="reveal-in" key={method}><PaymentStep key={method} payment={payment} method={method} payer={{ mode: 'guest', code: stay.code }} onPaid={handlePaid} /></div></Suspense></PaymentStepBoundary>
          )}
            </>
          )}
          {payment !== undefined && <PaymentMethodSwitch code={stay.code} method={method} canRegenerate={isPaymentMissing} hasNoCharge={isBoletoWaiting} onBusyChange={setIsSwitching} onChanged={(changed) => { setChangedMethod(changed.method); setPayment(changed.payment); }} />}
          <button type="button" className="stay-action stay-payment-refresh" onClick={() => setReloadCount((count) => count + 1)}>
            <Icon name="clock" /><span>{t('showcase.stays.payment.refresh')}</span>
          </button>
        </section>
      )}
    </div>
  );
}
