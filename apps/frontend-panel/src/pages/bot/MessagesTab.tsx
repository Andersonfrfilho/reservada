// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getEmailMode, listMessageHistory, resendMessages, type MessageHistoryItem, type MessageStatus } from '@/api/messagesApi';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useListQuery } from '@/hooks/useListQuery';
import { useResource } from '@/hooks/useResource';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { BatchActionBar } from '@/ui/BatchActionBar';
import { Chip } from '@/ui/Chip';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';
import { ExportMenu } from '@/ui/ExportMenu';
import { FilterBar, FilterField } from '@/ui/FilterBar';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { MailPreviewModal } from './MailPreviewModal';

const SEARCH_DEBOUNCE_MS = 250;
const SORTABLE_COLUMNS = ['createdAt', 'status', 'channel', 'template'];
const STATUS_LABEL: Readonly<Record<MessageStatus, string>> = { queued: 'Na fila', sent: 'Enviado', delivered: 'Entregue', failed: 'Falhou', skipped: 'Não enviado' };
const STATUS_TONE: Readonly<Record<MessageStatus, string>> = { queued: 'amber', sent: 'teal', delivered: 'green', failed: 'red', skipped: 'gray' };
const CHANNEL_LABEL = { email: 'E-mail', whatsapp: 'WhatsApp' } as const;

// Everything sent out through the notification module: who got what, when and how it ended; a resend is a new attempt linked to the first.
export function MessagesTab(): ReactNode {
  const toast = useToast();
  const listQuery = useListQuery({ multiKeys: ['status', 'channel'], sortableColumns: SORTABLE_COLUMNS });
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [previewId, setPreviewId] = useState<string | undefined>(undefined);
  const debouncedSearch = useDebouncedValue(listQuery.search, SEARCH_DEBOUNCE_MS);
  const apiQuery = { ...listQuery.query, search: debouncedSearch };
  const list = useResource(() => listMessageHistory(apiQuery), [JSON.stringify(apiQuery)]);
  const mode = useResource(() => getEmailMode(), []);
  const rows = list.data?.data ?? [];

  async function handleResend(ids: readonly string[]): Promise<void> {
    try {
      const result = await resendMessages(ids);
      if (result.skipped.length === 0) toast.success(`${result.resent} mensagem(ns) reenviada(s).`);
      else toast.error(`${result.resent} reenviada(s); ${result.skipped.length} não: ${[...new Set(result.skipped.map((entry) => entry.reason))].join(' · ')}`);
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    }
    setSelectedIds(new Set());
    list.reload();
  }

  const columns: readonly DataTableColumn<MessageHistoryItem>[] = [
    { id: 'createdAt', header: 'Quando', isSortable: true, render: (row) => formatDateTime(row.createdAt) },
    { id: 'channel', header: 'Canal', isSortable: true, render: (row) => CHANNEL_LABEL[row.channel] },
    { id: 'target', header: 'Destinatário', render: (row) => row.targetMasked ?? '—' },
    { id: 'template', header: 'Mensagem', isSortable: true, render: (row) => <>{row.templateLabel}{row.isResend ? <><br /><small className="muted">Reenvio</small></> : null}</> },
    { id: 'templateKey', header: 'Modelo', render: (row) => <code className="template-key">{row.templateKey}</code> },
    { id: 'status', header: 'Status', isSortable: true, render: (row) => <StatusCell row={row} onPreview={setPreviewId} /> },
    { id: 'actions', header: '', render: (row) => (row.canResend ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleResend([row.id])}>Reenviar</button> : null) },
  ];

  return (
    <>
      {mode.data?.isTestMode ? <p className="empty-note" role="status">Modo de teste: nenhum e-mail sai do servidor. Cada envio fica guardado aqui para você abrir e conferir.</p> : null}
      <FilterBar searchId="m-search" searchValue={listQuery.search} searchPlaceholder="Mensagem, modelo ou destinatário" onSearchChange={listQuery.setSearch} hasActiveFilters={listQuery.hasActiveFilters} onClear={listQuery.clear} total={list.data?.pagination.total}
        actions={<ExportMenu area="messages" query={apiQuery} total={list.data?.pagination.total} pageCount={rows.length} />}>
        <FilterField id="m-status" label="Status"><MultiSelectMenu id="m-status" label="Status" values={listQuery.multi.status} onChange={(next) => listQuery.setMulti('status', next)}
          options={Object.entries(STATUS_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
        <FilterField id="m-channel" label="Canal"><MultiSelectMenu id="m-channel" label="Canal" values={listQuery.multi.channel} onChange={(next) => listQuery.setMulti('channel', next)}
          options={Object.entries(CHANNEL_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
        <PeriodFilter id="m-period" label="Período" period={listQuery.period} onChange={listQuery.setPeriod} />
      </FilterBar>
      <BatchActionBar selectedCount={selectedIds.size} onClearSelection={() => setSelectedIds(new Set())}>
        <button type="button" className="btn btn-primary btn-small" onClick={() => void handleResend([...selectedIds])}>Reenviar</button>
      </BatchActionBar>
      {list.isLoading && !list.data ? <LoadingState label="Carregando envios…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhum envio encontrado" hint="Quando o sistema mandar um e-mail, ele aparece aqui. Ajuste os filtros se esperava algo." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Envios" columns={columns} rows={rows} getRowId={(row) => row.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort}
          selectedIds={selectedIds} onSelectedIdsChange={setSelectedIds}
          renderCard={(row) => (
            <>
              <span className="row"><strong>{row.templateLabel}</strong><StatusCell row={row} onPreview={setPreviewId} /></span>
              <code className="template-key">{row.templateKey}</code>
              <span className="muted">{CHANNEL_LABEL[row.channel]} · {row.targetMasked ?? '—'} · {formatDateTime(row.createdAt)}</span>
              {row.canResend ? <button type="button" className="btn btn-secondary btn-small" onClick={() => void handleResend([row.id])}>Reenviar</button> : null}
            </>
          )} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} /> : null}
      {previewId ? <MailPreviewModal mailId={previewId} onClose={() => setPreviewId(undefined)} /> : null}
    </>
  );
}

// Today shows just the hour; another day needs the date too.
function describeNextAttempt(isoInstant: string): string {
  const isToday = new Date(isoInstant).toDateString() === new Date().toDateString();
  return isToday ? `Próxima tentativa às ${formatRelativeTime(isoInstant)}` : `Próxima tentativa em ${formatDateTime(isoInstant)}`;
}

function StatusCell({ row, onPreview }: { readonly row: MessageHistoryItem; readonly onPreview: (mailId: string) => void }): ReactNode {
  return (
    <>
      <Chip tone={STATUS_TONE[row.status]}>{row.statusLabel}</Chip>
      {row.reason ? <><br /><small className="muted">{row.reason}</small></> : null}
      {row.retry?.nextAttemptAt ? <><br /><small className="muted">{describeNextAttempt(row.retry.nextAttemptAt)}</small></> : null}
      {row.capturedMailId ? <><br /><button type="button" className="btn btn-secondary btn-small" onClick={() => onPreview(row.capturedMailId ?? '')}>Ver o e-mail</button></> : null}
    </>
  );
}
