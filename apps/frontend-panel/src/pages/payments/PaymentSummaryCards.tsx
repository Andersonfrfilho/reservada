// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { getPaymentSummary } from '@/api/paymentSummaryApi';
import { useResource } from '@/hooks/useResource';
import { formatCents } from '@/lib/format';
import { PeriodFilter, type Period } from '@/ui/dateRange/PeriodFilter';
import { Icon, type IconName } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { Tooltip } from '@/ui/Tooltip';

const METHOD_LABEL: Readonly<Record<string, string>> = { pix: 'Pix', payment_link: 'Cartão', boleto: 'Boleto', debit: 'Débito (balcão)', cash: 'Dinheiro', transfer: 'Transferência' };

function currentMonth(): Period {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return { from: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`, to: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(last)}` };
}

function Card({ icon, title, value, hint, children }: { readonly icon: IconName; readonly title: string; readonly value: string; readonly hint: string; readonly children?: ReactNode }): ReactNode {
  return (
    <article className="summary-card">
      <Tooltip isWide text={hint}><h3 tabIndex={0}><Icon name={icon} />{title}</h3></Tooltip>
      <p className="summary-value">{value}</p>
      {children}
    </article>
  );
}

// The owner's money at a glance (T3.8): what came in and how, what is still to come, the deposits held, and how many paid pre-reservations became stays.
export function PaymentSummaryCards(): ReactNode {
  const [period, setPeriod] = useState<Period>(currentMonth);
  const isPeriodSet = period.from !== '' && period.to !== '';
  const summary = useResource(() => (isPeriodSet ? getPaymentSummary(period) : Promise.resolve(undefined)), [period.from, period.to]);
  const data = summary.data;
  const rate = data?.conversion.rate;
  return (
    <section className="detail-section payment-summary" aria-labelledby="payment-summary-title">
      <div className="payment-summary-head">
        <h2 id="payment-summary-title">Resumo do período</h2>
        <PeriodFilter id="payment-summary-period" label="Período" period={period} onChange={setPeriod} />
      </div>
      {summary.error ? <ErrorState message={summary.error} onRetry={summary.reload} /> : null}
      {!data && !summary.error ? <LoadingState label="Carregando…" /> : null}
      {data ? (
        <div className="summary-grid">
          <Card icon="download" title="Recebido" value={formatCents(data.received.totalCents)} hint="Pagamentos da estadia aprovados no período, já sem o que foi estornado. A caução fica fora: não é receita.">
            {data.received.byMethod.length === 0 ? <p className="muted">Nada recebido no período.</p> : (
              <ul className="summary-list">{data.received.byMethod.map((entry) => <li key={entry.method}><span>{METHOD_LABEL[entry.method] ?? entry.method}</span><strong>{formatCents(entry.amountCents)}</strong></li>)}</ul>
            )}
          </Card>
          <Card icon="clock" title="A receber" value={formatCents(data.receivable.pendingCents + data.receivable.balanceToChargeCents)} hint="Cobranças abertas hoje e saldos de estadias confirmadas que ainda não foram cobrados (saem sozinhos perto do vencimento).">
            <ul className="summary-list">
              <li><span>Cobranças abertas ({data.receivable.pendingCount})</span><strong>{formatCents(data.receivable.pendingCents)}</strong></li>
              <li><span>Saldos a cobrar ({data.receivable.balanceToChargeCount})</span><strong>{formatCents(data.receivable.balanceToChargeCents)}</strong></li>
            </ul>
          </Card>
          <Card icon="check" title="Conversão" value={rate === null || rate === undefined ? 'Sem reservas' : `${Math.round(rate * 100)}%`} hint="Das reservas aguardando pagamento feitas no período, quantas viraram estadia confirmada.">
            <ul className="summary-list">
              <li><span>Reservas</span><strong>{data.conversion.holds}</strong></li>
              <li><span>Confirmadas</span><strong>{data.conversion.confirmed}</strong></li>
              <li><span>Aguardando pagamento</span><strong>{data.conversion.waiting}</strong></li>
              <li><span>Expiradas</span><strong>{data.conversion.expired}</strong></li>
            </ul>
          </Card>
          <Card icon="alert" title="Cauções e contestações" value={formatCents(data.securityDeposits.heldCents)} hint="Cauções pagas ainda não devolvidas, e estornos e contestações registrados no período.">
            <ul className="summary-list">
              <li><span>Cauções em mãos</span><strong>{data.securityDeposits.heldCount}</strong></li>
              <li><span>Estornos</span><strong>{data.reversals.refunded}</strong></li>
              <li><span>Contestações</span><strong>{data.reversals.chargebacks}</strong></li>
            </ul>
          </Card>
        </div>
      ) : null}
    </section>
  );
}
