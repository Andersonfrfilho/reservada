// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { CLOSING_GROUP_BY, downloadPaymentClosing, getPaymentClosing, type ClosingGroupBy, type PaymentClosing } from '@/api/paymentClosingApi';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatIsoDate } from '@/lib/format';
import { PeriodFilter, type Period } from '@/ui/dateRange/PeriodFilter';
import { Icon } from '@/ui/Icon';
import { SelectMenu } from '@/ui/SelectMenu';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';
import { Tooltip } from '@/ui/Tooltip';

const METHOD_LABEL: Readonly<Record<string, string>> = {
  pix: 'Pix', payment_link: 'Cartão', credit_card: 'Cartão', boleto: 'Boleto', debit: 'Débito (balcão)', cash: 'Dinheiro (balcão)', transfer: 'Transferência (balcão)',
};
const GROUP_OPTIONS = [
  { id: CLOSING_GROUP_BY.DAY, label: 'Por dia' },
  { id: CLOSING_GROUP_BY.WEEK, label: 'Por semana' },
  { id: CLOSING_GROUP_BY.MONTH, label: 'Por mês' },
];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const PRINTING_CLASS = 'is-printing-closing';

function currentMonth(): Period {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return { from: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`, to: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(last)}` };
}

function bucketLabel(bucket: string, groupBy: ClosingGroupBy): string {
  if (groupBy === CLOSING_GROUP_BY.MONTH) return `${MONTHS[Number(bucket.slice(5, 7)) - 1] ?? ''}/${bucket.slice(0, 4)}`;
  if (groupBy === CLOSING_GROUP_BY.WEEK) return `Semana de ${formatIsoDate(bucket)}`;
  return formatIsoDate(bucket);
}

// Prints only the report (the browser's "Salvar como PDF" makes the PDF): a class on <html> hides the rest of the panel while the dialog is open.
function printReport(): void {
  const root = document.documentElement;
  root.classList.add(PRINTING_CLASS);
  window.addEventListener('afterprint', () => root.classList.remove(PRINTING_CLASS), { once: true });
  window.print();
}

function Totals({ data }: { readonly data: PaymentClosing }): ReactNode {
  const discountCents = data.sales.offerDiscountCents + data.sales.couponDiscountCents;
  return (
    <dl className="closing-totals">
      <div><Tooltip isWide text="Reservas confirmadas feitas no período, pelo preço de tabela, antes de qualquer desconto."><dt tabIndex={0}>Venda bruta</dt></Tooltip><dd>{formatCents(data.sales.grossCents)}</dd><small>{data.sales.count} reservas</small></div>
      <div><dt>Descontos de cupom</dt><dd className="is-negative">−{formatCents(data.sales.couponDiscountCents)}</dd><small>{data.sales.withCouponCount} com cupom</small></div>
      <div><dt>Descontos de oferta</dt><dd className="is-negative">−{formatCents(data.sales.offerDiscountCents)}</dd><small>ofertas automáticas</small></div>
      <div><Tooltip isWide text="Venda bruta menos os descontos: o valor que as reservas do período passaram a valer."><dt tabIndex={0}>Venda líquida</dt></Tooltip><dd>{formatCents(data.sales.netCents)}</dd><small>{discountCents > 0 && data.sales.grossCents > 0 ? `${(discountCents / data.sales.grossCents).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })} de desconto` : 'sem desconto'}</small></div>
      <div><Tooltip isWide text="Pagamentos da estadia aprovados no período, já sem o que foi estornado. A caução fica fora: não é receita. Valor cobrado do hóspede, antes da taxa da Stripe."><dt tabIndex={0}>Recebido</dt></Tooltip><dd>{formatCents(data.received.totalCents)}</dd><small>{data.received.byMethod.reduce((total, entry) => total + entry.count, 0)} pagamentos</small></div>
      <div><Tooltip isWide text="Hoje: cobranças abertas e saldos de estadias confirmadas ainda não cobrados."><dt tabIndex={0}>A receber</dt></Tooltip><dd>{formatCents(data.receivable.pendingCents + data.receivable.balanceToChargeCents)}</dd><small>posição de hoje</small></div>
    </dl>
  );
}

function Breakdowns({ data }: { readonly data: PaymentClosing }): ReactNode {
  return (
    <div className="closing-grid">
      <article className="summary-card">
        <h3>Recebido por forma</h3>
        {data.received.byMethod.length === 0 ? <p className="muted">Nada recebido no período.</p> : (
          <ul className="summary-list">{data.received.byMethod.map((entry) => <li key={entry.method}><span>{METHOD_LABEL[entry.method] ?? entry.method} ({entry.count})</span><strong>{formatCents(entry.amountCents)}</strong></li>)}</ul>
        )}
      </article>
      <article className="summary-card">
        <h3>Estornos e cancelamentos</h3>
        <ul className="summary-list">
          <li><span>Estornos da estadia ({data.refunds.stayCount})</span><strong>{formatCents(data.refunds.stayCents)}</strong></li>
          <li><span>Contestações</span><strong>{data.refunds.chargebackCount}</strong></li>
          <li><span>Canceladas ou expiradas ({data.lost.count})</span><strong>{formatCents(data.lost.netCents)}</strong></li>
        </ul>
      </article>
      <article className="summary-card">
        <h3>Caução</h3>
        <ul className="summary-list">
          <li><span>Recebida</span><strong>{formatCents(data.securityDeposits.receivedCents)}</strong></li>
          <li><span>Devolvida</span><strong>{formatCents(data.securityDeposits.refundedCents)}</strong></li>
          <li><span>Retida</span><strong>{formatCents(data.securityDeposits.retainedCents)}</strong></li>
          <li><span>Em mãos hoje</span><strong>{formatCents(data.securityDeposits.heldCents)}</strong></li>
        </ul>
      </article>
    </div>
  );
}

function PeriodTable({ data }: { readonly data: PaymentClosing }): ReactNode {
  return (
    <div className="closing-table-wrap">
      <table className="closing-table">
        <caption>Fechamento {GROUP_OPTIONS.find((option) => option.id === data.groupBy)?.label.toLowerCase()}</caption>
        <thead><tr><th scope="col">Período</th><th scope="col">Reservas</th><th scope="col">Bruta</th><th scope="col">Cupons</th><th scope="col">Ofertas</th><th scope="col">Líquida</th><th scope="col">Recebido</th><th scope="col">Estornado</th></tr></thead>
        <tbody>
          {data.rows.length === 0 ? <tr><td colSpan={8} className="muted">Nada no período.</td></tr> : data.rows.map((row) => (
            <tr key={row.bucket}>
              <th scope="row">{bucketLabel(row.bucket, data.groupBy)}</th><td>{row.count}</td><td>{formatCents(row.grossCents)}</td><td>{formatCents(row.couponDiscountCents)}</td>
              <td>{formatCents(row.offerDiscountCents)}</td><td>{formatCents(row.netCents)}</td><td>{formatCents(row.receivedCents)}</td><td>{formatCents(row.refundedCents)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th><td>{data.sales.count}</td><td>{formatCents(data.sales.grossCents)}</td><td>{formatCents(data.sales.couponDiscountCents)}</td>
            <td>{formatCents(data.sales.offerDiscountCents)}</td><td>{formatCents(data.sales.netCents)}</td><td>{formatCents(data.received.totalCents)}</td><td>{formatCents(data.refunds.stayCents)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CouponsTable({ data }: { readonly data: PaymentClosing }): ReactNode {
  return (
    <div className="closing-table-wrap">
      <table className="closing-table">
        <caption>Cupons e ofertas (quanto custou cada um)</caption>
        <thead><tr><th scope="col">Cupom ou oferta</th><th scope="col">Usos</th><th scope="col">Venda bruta</th><th scope="col">Desconto concedido</th><th scope="col">Venda líquida</th></tr></thead>
        <tbody>
          {data.coupons.length === 0 && data.offers.length === 0 ? <tr><td colSpan={5} className="muted">Nenhum cupom ou oferta usado no período.</td></tr> : null}
          {data.coupons.map((coupon) => (
            <tr key={`coupon-${coupon.code}`}><th scope="row"><code>{coupon.code}</code></th><td>{coupon.count}</td><td>{formatCents(coupon.grossCents)}</td><td>{formatCents(coupon.discountCents)}</td><td>{formatCents(coupon.netCents)}</td></tr>
          ))}
          {data.offers.map((offer) => (
            <tr key={`offer-${offer.name}`}><th scope="row">Oferta: {offer.name}</th><td>{offer.count}</td><td>—</td><td>{formatCents(offer.discountCents)}</td><td>—</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PackagesTable({ data }: { readonly data: PaymentClosing }): ReactNode {
  return (
    <div className="closing-table-wrap">
      <table className="closing-table">
        <caption>Por pacote</caption>
        <thead><tr><th scope="col">Pacote</th><th scope="col">Reservas</th><th scope="col">Bruta</th><th scope="col">Descontos</th><th scope="col">Líquida</th><th scope="col">Recebido</th></tr></thead>
        <tbody>
          {data.packages.length === 0 ? <tr><td colSpan={6} className="muted">Nada no período.</td></tr> : data.packages.map((entry) => (
            <tr key={entry.packageName}>
              <th scope="row">{entry.packageName}</th><td>{entry.count}</td><td>{formatCents(entry.grossCents)}</td><td>{formatCents(entry.couponDiscountCents + entry.offerDiscountCents)}</td>
              <td>{formatCents(entry.netCents)}</td><td>{formatCents(entry.receivedCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Fechamento (closing report): sales at full price, what coupons and offers cost, the net, what came in and how, refunds, deposits and what is still to come,
// by day, week or month, with the file for the accountant (CSV/XLSX) and a print view the browser saves as PDF.
export function ClosingReport(): ReactNode {
  const toast = useToast();
  const [period, setPeriod] = useState<Period>(currentMonth);
  const [groupBy, setGroupBy] = useState<ClosingGroupBy>(CLOSING_GROUP_BY.DAY);
  const [isDownloading, setIsDownloading] = useState(false);
  const isPeriodSet = period.from !== '' && period.to !== '';
  const closing = useResource(() => (isPeriodSet ? getPaymentClosing({ ...period, groupBy }) : Promise.resolve(undefined)), [period.from, period.to, groupBy]);
  const data = closing.data;

  async function download(format: 'csv' | 'xlsx'): Promise<void> {
    if (!isPeriodSet) return;
    setIsDownloading(true);
    try {
      await downloadPaymentClosing({ ...period, groupBy, format });
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <section className="detail-section payment-summary closing-report" aria-labelledby="closing-report-title">
      <div className="payment-summary-head">
        <h2 id="closing-report-title">Fechamento</h2>
        <div className="closing-controls">
          <PeriodFilter id="closing-period" label="Período" period={period} onChange={setPeriod} />
          <div className="field"><label htmlFor="closing-group">Agrupar</label><SelectMenu id="closing-group" label="Agrupar" options={GROUP_OPTIONS} value={groupBy} onChange={(value) => setGroupBy(value as ClosingGroupBy)} /></div>
          <div className="closing-actions">
            <button type="button" className="btn btn-secondary btn-small" disabled={!data || isDownloading} onClick={() => void download('xlsx')}><Icon name="sheet" />Planilha</button>
            <button type="button" className="btn btn-secondary btn-small" disabled={!data || isDownloading} onClick={() => void download('csv')}><Icon name="download" />CSV</button>
            <button type="button" className="btn btn-secondary btn-small" disabled={!data} onClick={printReport}><Icon name="file" />Imprimir / PDF</button>
          </div>
        </div>
      </div>
      {data ? <p className="closing-print-period">Período: {formatIsoDate(data.period.from)} a {formatIsoDate(data.period.to)}</p> : null}
      {closing.error ? <ErrorState message={closing.error} onRetry={closing.reload} /> : null}
      {!data && !closing.error ? <LoadingState label="Carregando…" /> : null}
      {data ? (
        <>
          <Totals data={data} />
          <PeriodTable data={data} />
          <CouponsTable data={data} />
          <PackagesTable data={data} />
          <Breakdowns data={data} />
          <p className="muted closing-note">Venda = reserva confirmada feita no período. Recebido = pagamentos aprovados no período, pelo valor cobrado do hóspede (a taxa da Stripe ainda não entra aqui).</p>
        </>
      ) : null}
    </section>
  );
}
