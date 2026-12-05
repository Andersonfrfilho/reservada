// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { errorMessage } from '@/api/http';
import { expensesApi, moneyToCents, type ExpenseOccurrence } from '@/api/expensesApi';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatIsoDate, todayIsoDate } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import { SelectMenu } from '@/ui/SelectMenu';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { AttachmentsDialog } from './expenses/AttachmentsDialog';
import { installmentLabel, monthLabel, monthPeriod, shiftMonth, STATUS_FILTER_OPTIONS, statusViewOf } from './expenses/expenseLabels';
import { NewExpenseDialog } from './expenses/NewExpenseDialog';
import { SettleDialog } from './expenses/SettleDialog';
import '@/styles/expenses.css';

const NO_SORT = (): void => undefined;

type Dialog = { readonly kind: 'new' } | { readonly kind: 'settle' | 'attachments'; readonly occurrence: ExpenseOccurrence } | undefined;

function amountOf(occurrence: ExpenseOccurrence): ReactNode {
  const expected = moneyToCents(occurrence.expectedAmount);
  if (occurrence.status !== 'paid' || occurrence.paidAmount === null) return formatCents(expected);
  const paid = moneyToCents(occurrence.paidAmount);
  return paid === expected ? formatCents(paid) : <>{formatCents(paid)} <small className="muted">(previsto {formatCents(expected)})</small></>;
}

function NameCell({ occurrence }: { readonly occurrence: ExpenseOccurrence }): ReactNode {
  const installment = installmentLabel(occurrence);
  return (
    <span className="expense-name">
      <strong>{occurrence.expenseName}</strong>
      <small className="muted">{[occurrence.supplier, occurrence.categoryName, installment, occurrence.expenseKind === 'fixed' ? 'fixa' : undefined].filter(Boolean).join(' · ')}</small>
    </span>
  );
}

// Panel > Contas a pagar: the bills of the month (fixed ones repeat by themselves), pay, undo, cancel and keep the bill or receipt.
// Data and rules from the SDK (`@adatechnology/expense-module`); attachments in the private bucket of the environment.
export function ExpensesPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const today = todayIsoDate();
  const [competence, setCompetence] = useState(today.slice(0, 7));
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(undefined);
  const period = monthPeriod(competence);
  const filter = { ...period, ...(status ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}) };
  const occurrences = useResource(() => expensesApi.occurrences(filter), [competence, status, search, reloadKey]);
  const summary = useResource(() => expensesApi.summary(filter), [competence, search, reloadKey]);
  const categories = useResource(() => expensesApi.categories(), [reloadKey]);
  const reload = (): void => setReloadKey((key) => key + 1);

  async function act(work: () => Promise<unknown>, success: string): Promise<void> {
    try {
      await work();
      toast.success(success);
      reload();
    } catch (caught: unknown) {
      toast.error(errorMessage(caught));
    }
  }

  async function handleCancel(occurrence: ExpenseOccurrence): Promise<void> {
    const isFixed = occurrence.expenseKind === 'fixed';
    const isConfirmed = await confirm({ title: 'Cancelar este vencimento?', message: `${occurrence.expenseName}, vencimento ${formatIsoDate(occurrence.dueDate)}, sai das contas do mês.${isFixed ? ' Os outros meses continuam.' : ''}`, confirmLabel: 'Cancelar vencimento', isDestructive: true });
    if (isConfirmed) await act(() => expensesApi.cancel(occurrence.id), 'Vencimento cancelado.');
  }

  async function handleStopFixed(occurrence: ExpenseOccurrence): Promise<void> {
    const isConfirmed = await confirm({ title: 'Encerrar a conta fixa?', message: `${occurrence.expenseName} para de gerar vencimentos. Os em aberto de hoje em diante são cancelados; os pagos ficam.`, confirmLabel: 'Encerrar', isDestructive: true });
    if (isConfirmed) await act(() => expensesApi.deactivate(occurrence.expenseId), 'Conta fixa encerrada.');
  }

  function Actions({ occurrence }: { readonly occurrence: ExpenseOccurrence }): ReactNode {
    return (
      <div className="action-row expense-actions">
        {occurrence.status === 'open' ? <button type="button" className="btn btn-primary btn-small" onClick={() => setDialog({ kind: 'settle', occurrence })}><Icon name="check" />Pagar</button> : null}
        {occurrence.status === 'paid' ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void act(() => expensesApi.reopen(occurrence.id), 'Pagamento desfeito.')}>Desfazer</button> : null}
        <button type="button" className="btn btn-secondary btn-small" onClick={() => setDialog({ kind: 'attachments', occurrence })}><Icon name="file" />Anexos</button>
        {occurrence.status === 'open' ? <button type="button" className="btn btn-secondary btn-small" aria-label={`Cancelar ${occurrence.expenseName}`} onClick={() => void handleCancel(occurrence)}><Icon name="close" /></button> : null}
        {occurrence.expenseKind === 'fixed' && occurrence.status === 'open' ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleStopFixed(occurrence)}>Encerrar fixa</button> : null}
      </div>
    );
  }

  function StatusChip({ occurrence }: { readonly occurrence: ExpenseOccurrence }): ReactNode {
    const view = statusViewOf(occurrence, today);
    return <Chip tone={view.tone}><Icon name={view.icon} />{view.label}</Chip>;
  }

  const rows = occurrences.data ?? [];
  const columns: readonly DataTableColumn<ExpenseOccurrence>[] = [
    { id: 'dueDate', header: 'Vencimento', render: (occurrence) => formatIsoDate(occurrence.dueDate) },
    { id: 'name', header: 'Conta', render: (occurrence) => <NameCell occurrence={occurrence} /> },
    { id: 'amount', header: 'Valor', render: amountOf },
    { id: 'status', header: 'Situação', render: (occurrence) => <><StatusChip occurrence={occurrence} />{occurrence.paidAt ? <small className="muted expense-paid-at">pago em {formatIsoDate(occurrence.paidAt)}</small> : null}</> },
    { id: 'actions', header: 'Ações', render: (occurrence) => <Actions occurrence={occurrence} /> },
  ];
  const data = summary.data;

  return (
    <>
      <PageHeader title="Contas a pagar" subtitle="As despesas da empresa: lance, pague e guarde o boleto. O lucro do período fica em Resultado." />
      <section className="detail-section expenses-head" aria-label="Mês">
        <div className="expenses-month">
          <button type="button" className="icon-btn" aria-label="Mês anterior" onClick={() => setCompetence(shiftMonth(competence, -1))}><Icon name="chevron-left" /></button>
          <h2>{monthLabel(competence)}</h2>
          <button type="button" className="icon-btn" aria-label="Próximo mês" onClick={() => setCompetence(shiftMonth(competence, 1))}><Icon name="chevron-right" /></button>
          {competence !== today.slice(0, 7) ? <button type="button" className="btn btn-secondary btn-small" onClick={() => setCompetence(today.slice(0, 7))}>Este mês</button> : null}
        </div>
        <div className="action-row">
          <Link className="btn btn-secondary" to="/resultado"><Icon name="activity" />Ver resultado</Link>
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: 'new' })}><Icon name="plus" />Nova conta</button>
        </div>
      </section>
      {data ? (
        <div className="expenses-summary" aria-label="Resumo do mês">
          <article><h3>Total do mês</h3><p>{formatCents(moneyToCents(data.total))}</p></article>
          <article className="is-paid"><h3>Pago ({data.count.paid})</h3><p>{formatCents(moneyToCents(data.paid))}</p></article>
          <article><h3>Em aberto ({data.count.open})</h3><p>{formatCents(moneyToCents(data.open))}</p></article>
          <article className={data.count.overdue > 0 ? 'is-overdue' : undefined}><h3>Vencido ({data.count.overdue})</h3><p>{formatCents(moneyToCents(data.overdue))}</p></article>
        </div>
      ) : null}
      <section className="detail-section" aria-label="Contas do mês">
        <div className="expenses-filters">
          <div className="field"><label htmlFor="expense-status">Situação</label><SelectMenu id="expense-status" label="Situação" options={STATUS_FILTER_OPTIONS} value={status} onChange={setStatus} /></div>
          <div className="field"><label htmlFor="expense-search">Buscar</label><input id="expense-search" type="search" maxLength={80} placeholder="Nome ou fornecedor" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        </div>
        {occurrences.isLoading && !occurrences.data ? <LoadingState label="Carregando contas…" /> : null}
        {occurrences.error && !occurrences.data ? <ErrorState message={occurrences.error} onRetry={occurrences.reload} /> : null}
        {occurrences.data && rows.length === 0 ? <EmptyState title="Nenhuma conta neste mês" hint="Lance a primeira em Nova conta. Contas fixas (aluguel, energia) se repetem sozinhas." /> : null}
        {rows.length > 0 ? (
          <DataTable label="Contas a pagar" columns={columns} rows={rows} getRowId={(occurrence) => occurrence.id} sortBy={undefined} sortDirection={undefined} onSortChange={NO_SORT}
            renderCard={(occurrence) => <><NameCell occurrence={occurrence} /><span>{formatIsoDate(occurrence.dueDate)} · {amountOf(occurrence)}</span><StatusChip occurrence={occurrence} /><Actions occurrence={occurrence} /></>} />
        ) : null}
      </section>
      {dialog?.kind === 'new' ? <NewExpenseDialog categories={categories.data ?? []} onCategoryCreated={() => undefined} onClose={() => setDialog(undefined)} onSaved={() => { setDialog(undefined); reload(); }} /> : null}
      {dialog?.kind === 'settle' ? <SettleDialog occurrence={dialog.occurrence} onClose={() => setDialog(undefined)} onSaved={() => { setDialog(undefined); reload(); }} /> : null}
      {dialog?.kind === 'attachments' ? <AttachmentsDialog occurrence={dialog.occurrence} onClose={() => setDialog(undefined)} /> : null}
    </>
  );
}
