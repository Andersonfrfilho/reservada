// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { serviceInvoicesApi, type ServiceInvoice } from '@/api/serviceInvoicesApi';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatDateTime } from '@/lib/format';
import { CHARGE_PURPOSE_LABEL } from '@/lib/paymentLabels';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { Icon } from '@/ui/Icon';
import { PaginationBar } from '@/ui/Pagination';
import { SelectMenu } from '@/ui/SelectMenu';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { INVOICE_STATUS_VIEW } from './serviceInvoiceLabels';
import '@/styles/connection.css';

const STATUS_OPTIONS = [{ id: '', label: 'Todas' }, ...Object.entries(INVOICE_STATUS_VIEW).map(([id, view]) => ({ id, label: view.label }))];
const NO_SORT = (): void => undefined;

type InvoiceActionsProps = { readonly invoice: ServiceInvoice; readonly canManage: boolean; readonly onChanged: () => void };

function StatusPill({ invoice }: { readonly invoice: ServiceInvoice }): ReactNode {
  const view = INVOICE_STATUS_VIEW[invoice.status] ?? { label: invoice.status, tone: 'gray' as const, icon: 'minus' as const };
  return <Chip tone={view.tone}><Icon name={view.icon} />{view.label}</Chip>;
}

function InvoiceActions({ invoice, canManage, onChanged }: InvoiceActionsProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [isBusy, setIsBusy] = useState(false);

  async function act(work: () => Promise<unknown>, success: string): Promise<void> {
    setIsBusy(true);
    try {
      await work();
      toast.success(success);
      onChanged();
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  async function openFile(kind: 'pdf' | 'xml'): Promise<void> {
    try {
      window.open((await serviceInvoicesApi.fileLink(invoice.id, kind)).url, '_blank', 'noopener');
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    }
  }

  async function handleCancel(): Promise<void> {
    const isConfirmed = await confirm({ title: 'Cancelar a nota?', message: `A nota ${invoice.number ?? ''} da reserva ${invoice.reservationCode} vai para a prefeitura cancelar. Isso não devolve o pagamento.`, confirmLabel: 'Cancelar a nota', isDestructive: true });
    if (isConfirmed) await act(() => serviceInvoicesApi.cancel(invoice.id), 'Cancelamento pedido.');
  }

  return (
    <div className="invoice-actions">
      {invoice.hasPdf ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void openFile('pdf')}><Icon name="download" />PDF</button> : null}
      {invoice.hasXml ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void openFile('xml')}><Icon name="file" />XML</button> : null}
      {canManage && invoice.status === 'error' ? <button type="button" className="btn btn-primary btn-small" disabled={isBusy} onClick={() => void act(() => serviceInvoicesApi.retry(invoice.id), 'Nota enviada de novo.')}>Enviar de novo</button> : null}
      {canManage && invoice.status === 'authorized' ? <button type="button" className="btn btn-danger btn-small" disabled={isBusy} onClick={() => void handleCancel()}><Icon name="close" />Cancelar</button> : null}
      {['requested', 'scheduled', 'synchronized', 'processing_cancellation'].includes(invoice.status) ? <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => void act(() => serviceInvoicesApi.refresh(invoice.id), 'Situação atualizada.')}>Atualizar</button> : null}
    </div>
  );
}

// Pagamentos > Notas fiscais: payments still without a note (issue with one click) and every note with its status, files and actions.
export function ServiceInvoicesSection({ canManage }: { readonly canManage: boolean }): ReactNode {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [status, setStatus] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [issuingId, setIssuingId] = useState<string | undefined>(undefined);
  const list = useResource(() => serviceInvoicesApi.list({ page, perPage, status: status || undefined }), [page, perPage, status, reloadKey]);
  const pending = useResource(() => serviceInvoicesApi.pendingCharges(), [reloadKey]);
  const reload = (): void => setReloadKey((key) => key + 1);
  const rows = list.data?.data ?? [];

  async function handleIssue(chargeId: string): Promise<void> {
    setIssuingId(chargeId);
    try {
      await serviceInvoicesApi.issue(chargeId);
      toast.success('Nota pedida. Ela aparece como emitida em alguns minutos.');
      reload();
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setIssuingId(undefined);
    }
  }

  const columns: readonly DataTableColumn<ServiceInvoice>[] = [
    { id: 'reservation', header: 'Reserva', render: (invoice) => <span className="mono">{invoice.reservationCode}</span> },
    { id: 'status', header: 'Situação', render: (invoice) => <><StatusPill invoice={invoice} />{invoice.statusDescription ? <small className="invoice-reason">{invoice.statusDescription}</small> : null}</> },
    { id: 'number', header: 'Número', render: (invoice) => invoice.number ?? '—' },
    { id: 'amount', header: 'Valor', render: (invoice) => formatCents(invoice.amountCents) },
    { id: 'createdAt', header: 'Pedida em', render: (invoice) => formatDateTime(invoice.createdAt) },
    { id: 'actions', header: 'Ações', render: (invoice) => <InvoiceActions invoice={invoice} canManage={canManage} onChanged={reload} /> },
  ];

  return (
    <section className="detail-section service-invoices" aria-labelledby="service-invoices-title">
      <h2 id="service-invoices-title">Notas fiscais</h2>
      {canManage && (pending.data?.length ?? 0) > 0 ? (
        <div className="invoice-pending">
          <h3>Pagamentos recebidos sem nota</h3>
          <ul className="connection-checks">
            {pending.data?.map((charge) => (
              <li key={charge.chargeId} className="connection-check">
                <span><strong className="mono">{charge.reservationCode}</strong> · {CHARGE_PURPOSE_LABEL[charge.purpose] ?? charge.purpose} · {formatCents(charge.amountCents)} <small className="muted">· pago em {formatDateTime(charge.paidAt)}</small></span>
                <button type="button" className="btn btn-primary btn-small" disabled={issuingId !== undefined} onClick={() => void handleIssue(charge.chargeId)}><Icon name="file" />{issuingId === charge.chargeId ? 'Pedindo…' : 'Emitir nota'}</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="invoice-filters">
        <div className="field"><label htmlFor="invoice-status">Situação</label><SelectMenu id="invoice-status" label="Situação" options={STATUS_OPTIONS} value={status} onChange={(next) => { setStatus(next); setPage(1); }} /></div>
        {list.data ? <span className="muted">{list.data.pagination.total} {list.data.pagination.total === 1 ? 'nota' : 'notas'}</span> : null}
      </div>
      {list.isLoading && !list.data ? <LoadingState label="Carregando notas…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhuma nota ainda" hint="Com a nota configurada em Empresa > Pagamento, ela aparece aqui a cada pagamento recebido." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Notas fiscais" columns={columns} rows={rows} getRowId={(invoice) => invoice.id} sortBy={undefined} sortDirection={undefined} onSortChange={NO_SORT}
          renderCard={(invoice) => <><strong className="mono">{invoice.reservationCode}</strong><StatusPill invoice={invoice} />{invoice.statusDescription ? <small className="invoice-reason">{invoice.statusDescription}</small> : null}<span>{formatCents(invoice.amountCents)}{invoice.number ? ` · nº ${invoice.number}` : ''}</span><InvoiceActions invoice={invoice} canManage={canManage} onChanged={reload} /></>} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={setPage} onPerPageChange={(next) => { setPerPage(next); setPage(1); }} /> : null}
    </section>
  );
}
