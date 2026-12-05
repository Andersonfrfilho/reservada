// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { getFinanceResult } from '@/api/expensesApi';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatIsoDate, todayIsoDate } from '@/lib/format';
import { PeriodFilter, type Period } from '@/ui/dateRange/PeriodFilter';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { Tooltip } from '@/ui/Tooltip';

import { monthPeriod } from './expenses/expenseLabels';
import '@/styles/expenses.css';

const REVENUE_HINT = {
  received: 'Pagamentos das reservas aprovados no período, já sem estornos. A caução fica fora: não é receita.',
  closing: 'Vendas do período pelo fechamento: valor bruto menos ofertas e cupons. Abaixo, o que de fato entrou no caixa.',
} as const;

function signed(cents: number): string {
  return cents < 0 ? `− ${formatCents(-cents)}` : formatCents(cents);
}

// Panel > Resultado: what came in, what went out (accounts to pay of the period) and the profit, realized and projected.
export function FinanceResultPage(): ReactNode {
  const [period, setPeriod] = useState<Period>(() => monthPeriod(todayIsoDate().slice(0, 7)));
  const isPeriodSet = period.from !== '' && period.to !== '';
  const result = useResource(() => (isPeriodSet ? getFinanceResult(period) : Promise.resolve(undefined)), [period.from, period.to]);
  const data = result.data;
  return (
    <>
      <PageHeader title="Resultado" subtitle="Receita menos contas a pagar: o lucro do período." />
      <section className="detail-section finance-result" aria-labelledby="finance-result-title">
        <div className="expenses-head">
          <h2 id="finance-result-title">{isPeriodSet ? `${formatIsoDate(period.from)} a ${formatIsoDate(period.to)}` : 'Escolha o período'}</h2>
          <PeriodFilter id="finance-result-period" label="Período" period={period} onChange={setPeriod} />
        </div>
        {result.error ? <ErrorState message={result.error} onRetry={result.reload} /> : null}
        {!data && !result.error && isPeriodSet ? <LoadingState label="Calculando…" /> : null}
        {data ? (
          <>
            <div className="expenses-summary result-summary">
              <article>
                <Tooltip isWide text={REVENUE_HINT[data.revenue.basis]}><h3 tabIndex={0}><Icon name="download" />Receita</h3></Tooltip>
                <p>{formatCents(data.revenue.netCents)}</p>
                {data.revenue.grossCents !== null ? <small className="muted">bruto {formatCents(data.revenue.grossCents)} · descontos {formatCents(data.revenue.discountCents ?? 0)}</small> : null}
                <small className="muted">recebido no caixa {formatCents(data.revenue.receivedCents)}</small>
              </article>
              <article>
                <Tooltip isWide text="Contas com vencimento no período: as pagas pelo valor pago, as em aberto pelo previsto. Canceladas ficam fora."><h3 tabIndex={0}><Icon name="out" />Despesas</h3></Tooltip>
                <p>{formatCents(data.expenses.totalCents)}</p>
                <small className="muted">pago {formatCents(data.expenses.paidCents)} · em aberto {formatCents(data.expenses.openCents)}</small>
              </article>
              <article className={data.profit.realizedCents < 0 ? 'is-overdue' : 'is-paid'}>
                <Tooltip isWide text="O que entrou no caixa menos o que já foi pago das contas do período."><h3 tabIndex={0}><Icon name="check" />Lucro realizado</h3></Tooltip>
                <p>{signed(data.profit.realizedCents)}</p>
              </article>
              <article className={data.profit.projectedCents < 0 ? 'is-overdue' : 'is-paid'}>
                <Tooltip isWide text="Receita líquida menos todas as contas do período, pagas ou não: o lucro quando tudo estiver recebido e pago."><h3 tabIndex={0}><Icon name="activity" />Lucro previsto</h3></Tooltip>
                <p>{signed(data.profit.projectedCents)}</p>
                <small className="muted">{data.profit.marginPercent === null ? 'sem receita no período' : `margem ${String(data.profit.marginPercent).replace('.', ',')}%`}</small>
              </article>
            </div>
            <h3>Despesas por categoria</h3>
            {data.expenses.byCategory.length === 0 ? <EmptyState title="Nenhuma conta no período" hint="Lance as despesas em Contas a pagar." action={<Link className="btn btn-primary" to="/contas-a-pagar">Abrir Contas a pagar</Link>} /> : (
              <table className="result-categories">
                <thead><tr><th scope="col">Categoria</th><th scope="col">Pago</th><th scope="col">Em aberto</th><th scope="col">Total</th><th scope="col">% da receita</th></tr></thead>
                <tbody>
                  {data.expenses.byCategory.map((category) => (
                    <tr key={category.categoryId}>
                      <th scope="row">{category.categoryName}</th>
                      <td>{formatCents(category.paidCents)}</td>
                      <td>{formatCents(category.openCents)}</td>
                      <td>{formatCents(category.totalCents)}</td>
                      <td>{data.revenue.netCents > 0 ? `${((category.totalCents / data.revenue.netCents) * 100).toFixed(1).replace('.', ',')}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        ) : null}
      </section>
    </>
  );
}
