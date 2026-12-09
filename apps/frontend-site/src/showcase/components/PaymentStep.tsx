// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PayerPaymentCard, PaymentsProvider, type PaymentsMessages } from '@adatechnology/payments-ui';
import '@adatechnology/payments-ui/styles.css';
import { useMemo, type ReactNode } from 'react';

import { formatHoldDeadline } from '../../lib/holdDeadline';

import type { CardPayer } from '../../api/publicApi';
import type { GuestCharge, GuestPayment, ReservationHold } from '../../api/types';
import { useCompanyTimeZone } from '../../context/useCompanyTimeZone';
import { CURRENT_LOCALE } from '../../i18n/currentLocale';
import { formatCurrencyCents } from '../../i18n/formatters';
import { pixQrBase64Of } from '../../payments/pixQrCode';
import { StripePaymentForm } from '../../payments/StripePaymentForm';
import { StripeWalletButtons } from '../../payments/StripeWalletButtons';
import { t } from '../../i18n/messages';
import { PAYER_MESSAGE_KEYS, payerLocaleOf, paymentStepOf } from '../paymentStep';
import { BoletoPanel } from './BoletoPanel';
import { CardPaymentForm } from './CardPaymentForm';
import { Icon } from './Icon';
import { PaymentSwitchSkeleton } from './PaymentSwitchSkeleton';
import { PixCouponRules } from './PixCouponRules';

import '../../styles/showcase/payment.css';
import '../../styles/showcase/card-payment.css';

// `payer`: who pays here (the hold's token or the signed-in guest); with a session it also brings the saved cards.
type PaymentStepProps = { readonly payment: GuestPayment | undefined; readonly method: ReservationHold['paymentMethod'] | undefined; readonly payer?: CardPayer | undefined; readonly onPaid?: (() => void) | undefined };

// Description and waiting text by purpose.
const CHARGE_COPY: Readonly<Record<string, { readonly description: string; readonly pendingText?: string }>> = {
  deposit: { description: 'payment.description' },
  full: { description: 'payment.descriptionFull' },
  balance: { description: 'payment.descriptionBalance', pendingText: 'payment.payerPendingTextBalance' },
  dishes: { description: 'payment.descriptionDishes', pendingText: 'payment.payerPendingTextDishes' },
  security_deposit: { description: 'payment.descriptionSecurityDeposit', pendingText: 'payment.payerPendingTextSecurityDeposit' },
};

const NOTE_MESSAGE = { creating: 'payment.creating', failed: 'payment.failed', boletoLater: 'payment.boletoLater', clearing: 'payment.clearing' } as const;

// Built once: the language is the URL's, fixed for the page load.
const PAYER_MESSAGES = Object.fromEntries(PAYER_MESSAGE_KEYS.map((key) => [key, t(`payment.payer.${key}`)])) as Partial<PaymentsMessages>;

// The payment right after the hold: Pix code and QR (with copy), the card link or the boleto, from the house payments component.
// A stay booked inside the cancellation deadline also shows the security deposit's own card, apart from the stay's money.
export function PaymentStep({ payment, method, payer, onPaid }: PaymentStepProps): ReactNode {
  const view = paymentStepOf(payment, method);
  const deposit = payment?.securityDeposit?.status === 'pending' ? payment.securityDeposit : undefined;
  if (view.kind === 'hidden' && deposit === undefined) return null;
  return (
    <>
      {view.kind === 'hidden' ? null : view.kind === 'pay' ? <PayerCard charge={view.charge} wallet={payment?.wallet ?? null} payer={payer} onPaid={onPaid} /> : view.kind === 'creating' ? (
        // The charge is being made: a skeleton the size of the QR / form holds the place (the same one the swap of the way to pay uses), with the plain words under it.
        <>
          <PaymentSwitchSkeleton />
          <p className="portal-note" role="status"><Icon name="message" /><span>{t(NOTE_MESSAGE.creating)}</span></p>
        </>
      ) : (
        <p className="portal-note" role="status">
          <Icon name="message" />
          <span>{t(NOTE_MESSAGE[view.kind])}</span>
        </p>
      )}
      {deposit === undefined ? null : <PayerCard charge={deposit} payer={payer} />}
    </>
  );
}

// One charge to pay; the balance and the security deposit have their own description and waiting text.
// The card (and Apple Pay / Google Pay) is paid in Stripe's form right here; the boleto shows its bar code and line here; the Pix code and QR come from the house component.
function PayerCard({ charge, wallet = null, payer, onPaid }: { readonly charge: GuestCharge; readonly wallet?: GuestCharge | null; readonly payer: CardPayer | undefined; readonly onPaid?: (() => void) | undefined }): ReactNode {
  const timeZone = useCompanyTimeZone();
  const copy = CHARGE_COPY[charge.purpose] ?? CHARGE_COPY['deposit'];
  const embedded = charge.embedded ?? null;
  // A card of Asaas is typed right here (and can be split); without who may pay it keeps the provider's own link.
  const isCardHere = charge.kind === 'payment_link' && charge.provider === 'asaas' && payer !== undefined;
  // A boleto shows its due date, never a countdown of minutes; the card has no clock of its own (the reservation's "Prazo para pagar" is the only deadline, a new card form is made on demand).
  const dueOn = charge.boleto === null ? undefined : formatHoldDeadline({ expiresAt: charge.dueAt, timeZone });
  // Stripe's Pix brings only the copy-and-paste code: the QR is drawn here from it.
  const pixQr = useMemo(() => (charge.pix === null ? null : charge.pix.qrCodeBase64 ?? pixQrBase64Of(charge.pix.copyPaste)), [charge.pix]);
  const messages = copy?.pendingText ? { ...PAYER_MESSAGES, payerPendingText: t(copy.pendingText) } : PAYER_MESSAGES;
  const isCard = isCardHere || embedded !== null;
  const deadline = isCard ? formatHoldDeadline({ expiresAt: charge.dueAt, timeZone }) : undefined;
  const splits = (charge.installmentOptions ?? []).filter((option) => option.count > 1).at(-1);
  return (
    <div className="guest-payment pay-fade-in">
      {isCard ? (
        // A card has no Pix code of its own to sit next to: the amount, the way to split it, the Pix coupon and the deadline come first, the card form right under them.
        <header className="payment-summary">
          <p className="payment-summary-description">{t(copy?.description ?? 'payment.description')}</p>
          <p className="payment-summary-label">{t('payment.summary.amountLabel')}</p>
          <p className="payment-summary-amount">{formatCurrencyCents(charge.amountCents)}</p>
          {splits === undefined ? null : <p className="payment-summary-line">{t('payment.summary.installmentsUpTo', { count: splits.count, amount: formatCurrencyCents(splits.installmentCents) })}</p>}
          {charge.pixOffer == null ? null : <p className="payment-summary-pix">{t('payment.summary.pixOffer', { amount: formatCurrencyCents(charge.pixOffer.amountCents), percent: charge.pixOffer.percent })}</p>}
          {charge.pixOffer == null ? null : <PixCouponRules percent={charge.pixOffer.percent} />}
          {deadline === undefined ? null : <p className="payment-summary-deadline">{t('payment.summary.deadline', { deadline })}</p>}
        </header>
      ) : (
        <PaymentsProvider locale={payerLocaleOf(CURRENT_LOCALE)} messages={messages} timeZone={timeZone}>
          <PayerPaymentCard
            amountCents={charge.amountCents} currency={charge.currency} description={t(copy?.description ?? 'payment.description')} status="pending" expiresAt={charge.boleto === null && embedded === null ? charge.dueAt : null}
            pix={charge.pix === null ? null : { copyPaste: charge.pix.copyPaste, qrCodeBase64: pixQr, ticketUrl: null }}
            paymentUrl={charge.paymentUrl} boleto={null}
          />
        </PaymentsProvider>
      )}
      {isCardHere && payer !== undefined ? <CardPaymentForm payer={payer} amountCents={charge.amountCents} purpose={charge.purpose} installmentOptions={charge.installmentOptions ?? []} onPaid={onPaid} /> : null}
      {isCardHere && wallet?.embedded ? <StripeWalletButtons publishableKey={wallet.embedded.publishableKey} clientSecret={wallet.embedded.clientSecret} onPaid={onPaid} /> : null}
      {embedded === null ? null : <StripePaymentForm publishableKey={embedded.publishableKey} clientSecret={embedded.clientSecret} amountCents={charge.amountCents} purpose={charge.purpose} payer={payer} onPaid={onPaid} />}
      {(charge.pixDiscountCents ?? 0) > 0 ? <p className="pix-discount-note" role="status">{t('payment.pixDiscountApplied', { saving: formatCurrencyCents(charge.pixDiscountCents ?? 0) })}</p> : null}
      {charge.boleto === null || dueOn === undefined ? null : <p className="boleto-hint" role="status">{t('payment.boleto.dueOn', { date: dueOn })}</p>}
      {charge.boleto === null ? null : <BoletoPanel identificationField={charge.boleto.identificationField} barCode={charge.boleto.barCode} url={charge.boleto.url} />}
    </div>
  );
}
