// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { Icon } from '@/ui/Icon';
import { PaginationBar } from '@/ui/Pagination';
import { SelectMenu } from '@/ui/SelectMenu';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { MESSAGE_STATUS_VIEW, MILESTONE_VIEW, postSaleApi, type PostSaleMessage } from './postSaleApi';

const STATUS_OPTIONS = [{ id: '', label: 'Todas' }, ...Object.entries(MESSAGE_STATUS_VIEW).map(([id, view]) => ({ id, label: view.label }))];
const NO_SORT = (): void => undefined;

function StatusPill({ message }: { readonly message: PostSaleMessage }): ReactNode {
  const view = MESSAGE_STATUS_VIEW[message.status] ?? { label: message.status, tone: 'gray' as const, icon: 'minus' as const };
  return <Chip tone={view.tone}><Icon name={view.icon} />{view.label}</Chip>;
}

// WhatsApp > Pós-venda > Envios: every milestone of every stay, with its status and why it did not go out; failed or skipped ones go again on request.
export function PostSaleMessagesSection(): ReactNode {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [status, setStatus] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const list = useResource(() => postSaleApi.messages({ page, perPage, status: status || undefined }), [page, perPage, status, reloadKey]);
  const rows = list.data?.data ?? [];

  async function handleResend(message: PostSaleMessage): Promise<void> {
    try {
      await postSaleApi.resend(message.id);
      toast.success('Mensagem na fila para sair agora.');
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    }
  }

  const resendButton = (message: PostSaleMessage): ReactNode => (message.status === 'failed' || message.status === 'skipped'
    ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleResend(message)}><Icon name="send" />Enviar de novo</button> : null);
  const columns: readonly DataTableColumn<PostSaleMessage>[] = [
    { id: 'reservation', header: 'Reserva', render: (message) => <><span className="mono">{message.reservationCode}</span> <small className="muted">{message.guestFirstName}</small></> },
    { id: 'milestone', header: 'Marco', render: (message) => MILESTONE_VIEW[message.milestone]?.label ?? message.milestone },
    { id: 'when', header: 'Quando', render: (message) => formatDateTime(message.sentAt ?? message.scheduledFor) },
    { id: 'status', header: 'Situação', render: (message) => <><StatusPill message={message} />{message.reason ? <small className="invoice-reason">{message.reason}</small> : null}</> },
    { id: 'actions', header: 'Ações', render: resendButton },
  ];

  return (
    <section className="detail-section post-sale-messages" aria-labelledby="post-sale-messages-title">
      <h2 id="post-sale-messages-title">Envios</h2>
      <div className="invoice-filters">
        <div className="field"><label htmlFor="post-sale-status">Situação</label><SelectMenu id="post-sale-status" label="Situação" options={STATUS_OPTIONS} value={status} onChange={(next) => { setStatus(next); setPage(1); }} /></div>
        {list.data ? <span className="muted">{list.data.pagination.total} {list.data.pagination.total === 1 ? 'envio' : 'envios'}</span> : null}
      </div>
      {list.isLoading && !list.data ? <LoadingState label="Carregando envios…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhum envio ainda" hint="Com o pós-venda ligado, cada reserva confirmada ganha os marcos aqui." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Envios do pós-venda" columns={columns} rows={rows} getRowId={(message) => message.id} sortBy={undefined} sortDirection={undefined} onSortChange={NO_SORT}
          renderCard={(message) => <><strong className="mono">{message.reservationCode}</strong><span>{MILESTONE_VIEW[message.milestone]?.label}</span><StatusPill message={message} />{message.reason ? <small className="invoice-reason">{message.reason}</small> : null}<small className="muted">{formatDateTime(message.sentAt ?? message.scheduledFor)}</small>{resendButton(message)}</>} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={setPage} onPerPageChange={(next) => { setPerPage(next); setPage(1); }} /> : null}
    </section>
  );
}
