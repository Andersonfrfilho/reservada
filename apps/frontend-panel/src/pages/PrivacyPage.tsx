// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { listDeletionRequests, resolveDeletionRequest, type DeletionRequest, type DeletionRequestStatus } from '@/api/legalApi';
import { useResource } from '@/hooks/useResource';
import { formatDateTime, formatIsoDate } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

const STATUS_LABEL: Readonly<Record<DeletionRequestStatus, { readonly label: string; readonly tone: string }>> = {
  pending: { label: 'Aguardando', tone: 'amber' },
  completed: { label: 'Atendido', tone: 'green' },
  declined: { label: 'Recusado', tone: 'gray' },
};

// Data-deletion requests from the guest area (LGPD art. 18): the team erases by hand, then records the outcome here.
export function PrivacyPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const list = useResource(listDeletionRequests, []);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);

  async function handleResolve(request: DeletionRequest, outcome: 'completed' | 'declined'): Promise<void> {
    const isCompleted = outcome === 'completed';
    const isConfirmed = await confirm({
      title: isCompleted ? 'Marcar como atendido' : 'Recusar pedido',
      message: isCompleted ? `Confirma que os dados de ${request.guestName} que não precisam ser mantidos por lei já foram apagados?` : `Recusar o pedido de ${request.guestName}? Avise a pessoa pelo contato dela.`,
      confirmLabel: isCompleted ? 'Atendido' : 'Recusar', isDestructive: !isCompleted,
    });
    if (!isConfirmed) return;
    setBusyId(request.id);
    try {
      await resolveDeletionRequest({ id: request.id, outcome });
      toast.success('Pedido registrado.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  function renderActions(request: DeletionRequest): ReactNode {
    if (request.status !== 'pending') return null;
    return (
      <span className="row-actions">
        <button type="button" className="btn btn-primary btn-small" disabled={busyId === request.id} onClick={() => void handleResolve(request, 'completed')}>Atendido</button>
        <button type="button" className="btn btn-secondary btn-small" disabled={busyId === request.id} onClick={() => void handleResolve(request, 'declined')}>Recusar</button>
      </span>
    );
  }

  const columns: readonly DataTableColumn<DeletionRequest>[] = [
    { id: 'guestName', header: 'Hóspede', render: (request) => request.guestName },
    { id: 'contact', header: 'Contato', render: (request) => [request.guestPhone, request.guestEmail].filter(Boolean).join(' · ') },
    { id: 'requestedAt', header: 'Pedido em', render: (request) => formatDateTime(request.requestedAt) },
    { id: 'deadlineOn', header: 'Responder até', render: (request) => formatIsoDate(request.deadlineOn) },
    { id: 'status', header: 'Situação', render: (request) => <Chip tone={STATUS_LABEL[request.status].tone}>{STATUS_LABEL[request.status].label}</Chip> },
    { id: 'actions', header: 'Ações', render: renderActions },
  ];
  const rows = list.data ?? [];
  return (
    <>
      <PageHeader title="Privacidade" subtitle="Pedidos de exclusão de dados feitos na área do hóspede. O prazo é de 15 dias." />
      {list.isLoading && !list.data ? <LoadingState /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhum pedido de exclusão" hint="Quando um hóspede pedir, o aviso aparece no sino." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Pedidos de exclusão de dados" columns={columns} rows={rows} getRowId={(request) => request.id} sortBy={undefined} sortDirection="asc" onSortChange={() => undefined}
          renderCard={(request) => <><strong>{request.guestName}</strong><small className="muted">{formatDateTime(request.requestedAt)} · {STATUS_LABEL[request.status].label}</small>{renderActions(request)}</>} />
      ) : null}
    </>
  );
}
