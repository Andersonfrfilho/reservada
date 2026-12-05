// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PayerPaymentCard, PaymentsProvider, type PaymentsMessages } from '@adatechnology/payments-ui';
import '@adatechnology/payments-ui/styles.css';
import { useMemo, type ReactNode } from 'react';

import type { GuestCharge, GuestPayment, ReservationHold } from '../../api/types';
import { useCompanyTimeZone } from '../../context/useCompanyTimeZone';
import { CURRENT_LOCALE } from '../../i18n/currentLocale';
import { pixQrBase64Of } from '../../payments/pixQrCode';
import { StripePaymentForm } from '../../payments/StripePaymentForm';
import { t } from '../../i18n/messages';
import { PAYER_MESSAGE_KEYS, payerLocaleOf, paymentStepOf } from '../paymentStep';
import { BoletoPanel } from './BoletoPanel';
import { CardPaymentForm, type CardPayer } from './CardPaymentForm';
import { Icon } from './Icon';

import '../../styles/showcase/payment.css';
import '../../styles/showcase/card-payment.css';

// `payer`: who may pay the card here (the hold's token or the signed-in guest); without it the card keeps the provider's link.
type PaymentStepProps = { readonly payment: GuestPayment | undefined; readonly method: ReservationHold['paymentMethod'] | undefined; readonly payer?: CardPayer | undefined };

// Description and waiting text by purpose.
const CHARGE_COPY: Readonly<Record<string, { readonly description: string; readonly pendingText?: string }>> = {
  deposit: { description: 'payment.description' },
  full: { description: 'payment.descriptionFull' },
  balance: { description: 'payment.descriptionBalance', pendingText: 'payment.payerPendingTextBalance' },
  security_deposit: { description: 'payment.descriptionSecurityDeposit', pendingText: 'payment.payerPendingTextSecurityDeposit' },
};

const NOTE_MESSAGE = { creating: 'payment.creating', failed: 'payment.failed', boletoLater: 'payment.boletoLater', clearing: 'payment.clearing' } as const;

// Built once: the language is the URL's, fixed for the page load.
const PAYER_MESSAGES = Object.fromEntries(PAYER_MESSAGE_KEYS.map((key) => [key, t(`payment.payer.${key}`)])) as Partial<PaymentsMessages>;

// The payment right after the hold: Pix code and QR (with copy), the card link or the boleto, from the house payments component.
// A stay booked inside the cancellation deadline also shows the security deposit's own card, apart from the stay's money.
export function PaymentStep({ payment, method, payer }: PaymentStepProps): ReactNode {
  const view = paymentStepOf(payment, method);
  const deposit = payment?.securityDeposit?.status === 'pending' ? payment.securityDeposit : undefined;
  if (view.kind === 'hidden' && deposit === undefined) return null;
  return (
    <>
      {view.kind === 'hidden' ? null : view.kind === 'pay' ? <PayerCard charge={view.charge} payer={payer} /> : (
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
// The card is typed and paid right here; the boleto shows its bar code and line here; the Pix code and QR come from the house component.
function PayerCard({ charge, payer }: { readonly charge: GuestCharge; readonly payer: CardPayer | undefined }): ReactNode {
  const timeZone = useCompanyTimeZone();
  const copy = CHARGE_COPY[charge.purpose] ?? CHARGE_COPY['deposit'];
  const isCardHere = charge.kind === 'payment_link' && payer !== undefined;
  const embedded = charge.embedded ?? null;
  // Stripe's Pix brings only the copy-and-paste code: the QR is drawn here from it.
  const pixQr = useMemo(() => (charge.pix === null ? null : charge.pix.qrCodeBase64 ?? pixQrBase64Of(charge.pix.copyPaste)), [charge.pix]);
  const messages = copy?.pendingText ? { ...PAYER_MESSAGES, payerPendingText: t(copy.pendingText) } : PAYER_MESSAGES;
  return (
    <div className="guest-payment">
      <PaymentsProvider locale={payerLocaleOf(CURRENT_LOCALE)} messages={messages} timeZone={timeZone}>
        <PayerPaymentCard
          amountCents={charge.amountCents} currency={charge.currency} description={t(copy?.description ?? 'payment.description')} status="pending" expiresAt={charge.dueAt}
          pix={charge.pix === null ? null : { copyPaste: charge.pix.copyPaste, qrCodeBase64: pixQr, ticketUrl: null }}
          paymentUrl={isCardHere || embedded !== null ? null : charge.paymentUrl} boleto={null}
        />
      </PaymentsProvider>
      {embedded === null ? null : <StripePaymentForm publishableKey={embedded.publishableKey} clientSecret={embedded.clientSecret} />}
      {isCardHere && payer !== undefined ? <CardPaymentForm payer={payer} amountCents={charge.amountCents} purpose={charge.purpose} /> : null}
      {charge.boleto === null ? null : <BoletoPanel identificationField={charge.boleto.identificationField} barCode={charge.boleto.barCode} url={charge.boleto.url} />}
    </div>
  );
}
