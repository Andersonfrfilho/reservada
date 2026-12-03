// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PayerPaymentCard, PaymentsProvider, type PaymentsMessages } from '@adatechnology/payments-ui';
import '@adatechnology/payments-ui/styles.css';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { GuestPayment, ReservationHold } from '../../api/types';
import { CURRENT_LOCALE } from '../../i18n/currentLocale';
import { t } from '../../i18n/messages';
import { PAYER_MESSAGE_KEYS, payerLocaleOf, paymentStepOf } from '../paymentStep';
import { Icon } from './Icon';

import '../../styles/showcase/payment.css';

type PaymentStepProps = { readonly payment: GuestPayment | undefined; readonly method: ReservationHold['paymentMethod'] | undefined; readonly onClose: () => void };

const NOTE_MESSAGE = { creating: 'payment.creating', failed: 'payment.failed', boletoLater: 'payment.boletoLater' } as const;

const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';
// Built once: the language is the URL's, fixed for the page load.
const PAYER_MESSAGES = Object.fromEntries(PAYER_MESSAGE_KEYS.map((key) => [key, t(`payment.payer.${key}`)])) as Partial<PaymentsMessages>;

// The payment right after the hold: Pix code and QR (with copy), the card link or the boleto, from the house payments component.
export function PaymentStep({ payment, method, onClose }: PaymentStepProps): ReactNode {
  const view = paymentStepOf(payment, method);
  if (view.kind === 'hidden') return null;
  if (view.kind !== 'pay') {
    return (
      <p className="portal-note" role="status">
        <Icon name="message" />
        <span>{t(NOTE_MESSAGE[view.kind])} <Link to="/conta" onClick={onClose}>{t('reservation.common.trackInAccount')}</Link></span>
      </p>
    );
  }
  const { charge } = view;
  return (
    <div className="guest-payment">
      <PaymentsProvider locale={payerLocaleOf(CURRENT_LOCALE)} messages={PAYER_MESSAGES} timeZone={BUSINESS_TIME_ZONE}>
        <PayerPaymentCard
          amountCents={charge.amountCents} currency={charge.currency} description={t('payment.description')} status="pending" expiresAt={charge.dueAt}
          pix={charge.pix === null ? null : { copyPaste: charge.pix.copyPaste, qrCodeBase64: charge.pix.qrCodeBase64, ticketUrl: null }}
          paymentUrl={charge.paymentUrl} boleto={charge.boleto === null ? null : { url: charge.boleto.url, identificationField: charge.boleto.identificationField, barCode: null }}
        />
      </PaymentsProvider>
    </div>
  );
}
