// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ChargeDetail, ChargesTable, PaymentsProvider, type PaymentsLabels, type RenderSelect } from '@adatechnology/payments-ui';
import '@adatechnology/payments-ui/styles.css';
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { paymentsAdminApi } from '@/api/paymentsAdminApi';
import { retryReservationCharge } from '@/api/paymentSummaryApi';
import { useAuth } from '@/auth/AuthContext';
import { getReservationPayment } from '@/api/reservationsApi';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatDateTime } from '@/lib/format';
import { CHARGE_PROVIDER_LABEL, CHARGE_PURPOSE_LABEL, describeChargeFailure, PAYMENT_STATE_VIEW } from '@/lib/paymentLabels';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { SelectMenu } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

import '@/styles/payments.css';

import { DisputeEvidenceButton } from './DisputeEvidenceButton';
import { ReservationInvoices } from './ReservationInvoices';
import { SecurityDepositBlock } from './SecurityDepositBlock';
import { StripeReferences } from './StripeReferences';

type ReservationPaymentsProps = { readonly reservationId: string; readonly reservationCode: string; readonly onChanged: () => void };

const renderSelect: RenderSelect = (props) => (
  <div className="field"><label htmlFor={props.id}>{props.label}</label><SelectMenu {...props} /></div>
);

// The money of one pre-reservation: what the charge is doing now (and why it was not made), then every charge with its detail and the cancel of an open one.
export function ReservationPayments({ reservationId, reservationCode, onChanged }: ReservationPaymentsProps): ReactNode {
  const payment = useResource(() => getReservationPayment(reservationId), [reservationId]);
  const [openChargeId, setOpenChargeId] = useState<string | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);
  const [isRetrying, setIsRetrying] = useState(false);
  const toast = useToast();
  const view = payment.data ? PAYMENT_STATE_VIEW[payment.data.state] : undefined;
  const creation = payment.data?.creation;
  const { staff, can } = useAuth();
  // Refunds show who proposed and approved: the panel knows only the person signed in, never an id on the screen.
  const labels: PaymentsLabels = {
    reference: () => `Reserva ${reservationCode}`, purpose: (purpose) => CHARGE_PURPOSE_LABEL[purpose] ?? purpose,
    actor: (actorId) => (actorId === staff?.id ? 'Você' : 'Outra pessoa da equipe'),
    provider: (providerId) => CHARGE_PROVIDER_LABEL[providerId] ?? 'Provedor de pagamento',
  };

  async function handleRetry(): Promise<void> {
    setIsRetrying(true);
    try {
      await retryReservationCharge(reservationId);
      toast.success('Cobrança gerada de novo.');
      handleChanged();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsRetrying(false);
    }
  }

  function handleChanged(): void {
    setReloadKey((key) => key + 1);
    payment.reload();
    onChanged();
  }

  return (
    <section className="detail-section reservation-payments" aria-labelledby={`payments-${reservationId}`}>
      <h3 id={`payments-${reservationId}`}>Pagamentos</h3>
      {view ? (
        <p className="payment-state">
          <Chip tone={view.tone}><Icon name={view.icon} />{view.label}</Chip>
          {creation ? <span className="muted">Tentativa {creation.attempts} de {creation.maxAttempts}{creation.nextAttemptAt ? `, próxima às ${formatDateTime(creation.nextAttemptAt)}` : ''}</span> : null}
        </p>
      ) : null}
      {payment.data?.state === 'charge_failed' ? (
        <div className="payment-failure-block">
          <p className="payment-failure" role="status"><Icon name="alert" />{describeChargeFailure(payment.data.failureReason)}</p>
          <button type="button" className="btn btn-secondary" aria-busy={isRetrying} disabled={isRetrying} onClick={() => void handleRetry()}><Icon name="check" />{isRetrying ? 'Gerando…' : 'Gerar a cobrança de novo'}</button>
        </div>
      ) : null}
      {(payment.data?.pixDiscountCents ?? 0) > 0 ? <p className="payment-note" role="status"><Icon name="check" />Desconto do Pix aplicado na cobrança: {formatCents(payment.data?.pixDiscountCents ?? 0)}. O valor total da reserva não muda.</p> : null}
      {payment.data?.stripe ? <StripeReferences stripe={payment.data.stripe} installments={payment.data.installments} /> : null}
      <SecurityDepositBlock reservationId={reservationId} reloadKey={reloadKey} onChanged={handleChanged} />
      {can('company:manage') ? <DisputeEvidenceButton reservationId={reservationId} /> : null}
      <div className="reservada-payments">
        <PaymentsProvider adminApi={paymentsAdminApi} labels={labels} locale="pt-BR" renderSelect={renderSelect} {...(staff ? { actorId: staff.id, timeZone: staff.tenant.timezone } : {})}>
          {openChargeId === undefined
            ? <ChargesTable reference={`reservation:${reservationId}`} reloadKey={reloadKey} onOpen={(charge) => setOpenChargeId(charge.id)} isTitleHidden />
            : <ChargeDetail chargeId={openChargeId} onBack={() => setOpenChargeId(undefined)} onChanged={handleChanged} />}
        </PaymentsProvider>
      </div>
      <ReservationInvoices reservationId={reservationId} reloadKey={reloadKey} />
    </section>
  );
}
