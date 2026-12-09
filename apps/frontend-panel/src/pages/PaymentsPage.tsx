// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ChargeDetail, ChargesTable, PaymentsProvider, WebhookEventsPanel, type PaymentsLabels, type RenderSelect } from '@adatechnology/payments-ui';
import '@adatechnology/payments-ui/styles.css';
import { useState, type ReactNode } from 'react';

import { paymentsAdminApi, type ReservadaWebhookNotice } from '@/api/paymentsAdminApi';
import { useAuth } from '@/auth/AuthContext';
import { CHARGE_PROVIDER_LABEL, CHARGE_PURPOSE_LABEL } from '@/lib/paymentLabels';
import { PageHeader } from '@/ui/PageHeader';
import { SelectMenu } from '@/ui/SelectMenu';

import { ClosingReport } from './payments/ClosingReport';
import { PaymentSummaryCards } from './payments/PaymentSummaryCards';
import '@/styles/payments.css';

const RESERVATION_PREFIX = 'reservation:';
const ORDER_PREFIX = 'order:';
const renderSelect: RenderSelect = (props) => (
  <div className="field"><label htmlFor={props.id}>{props.label}</label><SelectMenu {...props} /></div>
);

// Panel > Pagamentos: the owner's summary, every charge of the company (detail, refund, desk, cancel) and the Stripe notices that need attention, processed again one by one or in bulk.
export function PaymentsPage(): ReactNode {
  const { staff, can } = useAuth();
  const [openChargeId, setOpenChargeId] = useState<string | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);
  const labels: PaymentsLabels = {
    reference: (reference) => (reference.startsWith(RESERVATION_PREFIX) ? `Reserva ${reference.slice(RESERVATION_PREFIX.length, RESERVATION_PREFIX.length + 8)}…` : reference.startsWith(ORDER_PREFIX) ? `Pedido de pratos ${reference.slice(ORDER_PREFIX.length, ORDER_PREFIX.length + 8)}…` : reference),
    purpose: (purpose) => CHARGE_PURPOSE_LABEL[purpose] ?? purpose,
    actor: (actorId) => (actorId === staff?.id ? 'Você' : 'Outra pessoa da equipe'),
    provider: (providerId) => CHARGE_PROVIDER_LABEL[providerId] ?? 'Provedor de pagamento',
    webhookReason: (event) => (event as ReservadaWebhookNotice).reason,
  };
  return (
    <>
      <PageHeader title="Pagamentos" subtitle="O dinheiro das reservas e dos pedidos de pratos pagos online: o que entrou, o que falta, as cobranças e os avisos da Stripe." />
      {can('company:manage') ? <PaymentSummaryCards /> : null}
      {can('company:manage') ? <ClosingReport /> : null}
      <div className="reservada-payments payments-page">
        <PaymentsProvider adminApi={paymentsAdminApi} labels={labels} locale="pt-BR" renderSelect={renderSelect} {...(staff ? { actorId: staff.id, timeZone: staff.tenant.timezone } : {})}>
          <section className="detail-section" aria-label="Cobranças">
            {openChargeId === undefined
              ? <ChargesTable reloadKey={reloadKey} onOpen={(charge) => setOpenChargeId(charge.id)} />
              : <ChargeDetail chargeId={openChargeId} onBack={() => setOpenChargeId(undefined)} onChanged={() => setReloadKey((key) => key + 1)} />}
          </section>
          {can('settings:manage') ? <section className="detail-section" aria-label="Avisos da Stripe"><WebhookEventsPanel reloadKey={reloadKey} /></section> : null}
        </PaymentsProvider>
      </div>
    </>
  );
}
