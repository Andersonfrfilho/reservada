// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { decideCancellation, listCancellationRequests, releaseCancelBlock, type CancellationRequest, type CancellationStatus } from '@/api/cancellationRequestsApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatIsoDate } from '@/lib/format';
import { MoneyInput } from '@/pages/catalog/packageRules/MoneyInput';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

const STATUS_LABEL: Record<CancellationStatus, string> = { requested: 'Aguardando decisão', approved: 'Aprovado', declined: 'Recusado' };
const STATUS_TONE: Record<CancellationStatus, string> = { requested: 'amber', approved: 'teal', declined: 'gray' };

const COLUMNS: readonly DataTableColumn<CancellationRequest>[] = [
  { id: 'code', header: 'Reserva', render: (item) => <><strong>{item.reservationCode}</strong><br /><small className="muted">{item.guestName}</small></> },
  { id: 'dates', header: 'Entrada', render: (item) => formatIsoDate(item.checkIn) },
  { id: 'paid', header: 'Pago', render: (item) => formatCents(item.paidCents) },
  { id: 'suggested', header: 'Devolver pela regra', render: (item) => `${formatCents(item.suggestedRefundCents)} (${item.suggestedPercent}%)` },
  { id: 'status', header: 'Situação', render: (item) => <Chip tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Chip> },
];

type DetailProps = { readonly item: CancellationRequest; readonly isBusy: boolean; readonly onDecide: (item: CancellationRequest, body: { decision: 'approve' | 'decline'; approvedRefundCents?: number; note: string }) => void; readonly onRelease: (item: CancellationRequest) => void };

function CancellationDetail({ item, isBusy, onDecide, onRelease }: DetailProps): ReactNode {
  const [refundCents, setRefundCents] = useState(item.suggestedRefundCents);
  const [note, setNote] = useState('');
  const fieldId = `cancel-${item.id}`;
  return (
    <div className="order-detail">
      <p>{item.daysBeforeCheckIn} dias antes da entrada · pago {formatCents(item.paidCents)} · pela regra, devolver <strong>{formatCents(item.suggestedRefundCents)}</strong> ({item.suggestedPercent}%).</p>
      {item.guestReason ? <p>Motivo do hóspede: {item.guestReason}</p> : <p className="muted">O hóspede não informou o motivo.</p>}
      {item.status === 'requested' ? (
        <>
          <div className="field"><label htmlFor={`${fieldId}-amount`}>Valor a devolver</label><MoneyInput id={`${fieldId}-amount`} cents={refundCents} onChange={setRefundCents} /><small>Outro valor que não o da regra exige um motivo. A devolução fica como proposta de estorno: outra pessoa autorizada ainda precisa aprovar em Pagamentos.</small></div>
          <div className="field"><label htmlFor={`${fieldId}-note`}>Motivo ou recado ao hóspede</label><textarea id={`${fieldId}-note`} rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></div>
          <div className="action-row">
            <button type="button" className="btn btn-primary btn-small" disabled={isBusy} onClick={() => onDecide(item, { decision: 'approve', approvedRefundCents: refundCents, note })}>Aprovar e cancelar a reserva</button>
            <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => onDecide(item, { decision: 'decline', note })}>Recusar</button>
          </div>
        </>
      ) : (
        <p className="muted">{item.status === 'approved' ? `Aprovado: devolução de ${formatCents(item.approvedRefundCents ?? 0)}.` : 'Recusado.'}{item.decisionNote ? ` ${item.decisionNote}` : ''}</p>
      )}
      {item.guestAccountId !== null ? (
        <div className="action-row"><button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => onRelease(item)}>Liberar este hóspede para reservar de novo</button></div>
      ) : null}
    </div>
  );
}

// Panel > Cancelamentos: the guests' requests to cancel a PAID reservation. Approving cancels the reservation and proposes the refund (a second person approves it in Pagamentos).
export function CancellationsPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const list = useResource(listCancellationRequests, []);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);

  async function handleDecide(item: CancellationRequest, body: { decision: 'approve' | 'decline'; approvedRefundCents?: number; note: string }): Promise<void> {
    const isApprove = body.decision === 'approve';
    const isConfirmed = await confirm({
      title: isApprove ? `Cancelar a reserva ${item.reservationCode}?` : `Recusar o pedido de ${item.guestName}?`,
      message: isApprove ? `A reserva será cancelada, as datas ficam livres e a devolução de ${formatCents(body.approvedRefundCents ?? 0)} vira uma proposta de estorno.` : 'A reserva continua valendo e o hóspede é avisado da recusa.',
      confirmLabel: isApprove ? 'Cancelar a reserva' : 'Recusar', isDestructive: true,
    });
    if (!isConfirmed) return;
    setBusyId(item.id);
    try {
      await decideCancellation(item.id, body);
      toast.success(isApprove ? 'Reserva cancelada e devolução proposta.' : 'Pedido recusado.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleRelease(item: CancellationRequest): Promise<void> {
    if (item.guestAccountId === null) return;
    const isConfirmed = await confirm({ title: `Liberar ${item.guestName}?`, message: 'O hóspede volta a poder reservar e a contagem de cancelamentos do ano recomeça a partir de agora.', confirmLabel: 'Liberar', isDestructive: false });
    if (!isConfirmed) return;
    setBusyId(item.id);
    try {
      await releaseCancelBlock(item.guestAccountId);
      toast.success('Hóspede liberado.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  const rows = list.data ?? [];
  return (
    <>
      <PageHeader title="Cancelamentos" subtitle="Pedidos de hóspedes para cancelar uma reserva já paga. Há dinheiro a devolver: decida cada pedido." />
      {list.isLoading && !list.data ? <LoadingState variant="rows" label="Carregando pedidos…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhum pedido de cancelamento" hint="Quando um hóspede pedir para cancelar uma reserva paga, o pedido aparece aqui." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Pedidos de cancelamento" columns={COLUMNS} rows={rows} getRowId={(item) => item.id} sortBy={undefined} sortDirection="asc" onSortChange={() => undefined}
          selectedIds={new Set()} onSelectedIdsChange={() => undefined}
          renderDetail={(item) => <CancellationDetail item={item} isBusy={busyId === item.id} onDecide={(...args) => void handleDecide(...args)} onRelease={(target) => void handleRelease(target)} />}
          renderCard={(item) => (
            <>
              <div className="order-head"><div><strong>{item.guestName}</strong><br /><small className="muted">{item.reservationCode}</small></div><Chip tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Chip></div>
              <CancellationDetail item={item} isBusy={busyId === item.id} onDecide={(...args) => void handleDecide(...args)} onRelease={(target) => void handleRelease(target)} />
            </>
          )} />
      ) : null}
    </>
  );
}
