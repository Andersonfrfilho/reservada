// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { changeVisitStatus, listVisits, type VisitOccasion, type VisitRequest, type VisitStatus } from '@/api/visitsApi';
import { useListQuery } from '@/hooks/useListQuery';
import { useResource } from '@/hooks/useResource';
import { formatIsoDate } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { FilterBar, FilterField } from '@/ui/FilterBar';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

const STATUS_LABEL: Record<VisitStatus, string> = { pending: 'Aguardando', confirmed: 'Confirmada', declined: 'Recusada' };
const STATUS_TONE: Record<VisitStatus, string> = { pending: 'amber', confirmed: 'teal', declined: 'gray' };
const OCCASION_LABEL: Record<VisitOccasion, string> = { wedding: 'Casamento', birthday: 'Aniversário', party: 'Festa', corporate: 'Confraternização', other: 'Outro' };
const SORTABLE_COLUMNS = ['eventDate', 'guests', 'createdAt'];

function describeOccasion(visit: VisitRequest): string {
  return visit.occasionKind === 'other' && visit.occasionNote ? visit.occasionNote : OCCASION_LABEL[visit.occasionKind];
}

function describeWish(visit: VisitRequest): string {
  if (visit.visitDate === null) return 'Sem preferência de dia';
  return `${formatIsoDate(visit.visitDate)}${visit.visitTime === null ? '' : ` às ${visit.visitTime}`}`;
}

const COLUMNS: readonly DataTableColumn<VisitRequest>[] = [
  { id: 'code', header: 'Código', render: (visit) => visit.code },
  { id: 'guestName', header: 'Quem pediu', render: (visit) => <><strong>{visit.guestName}</strong><br /><small className="muted">{visit.guestPhoneFormatted}</small></> },
  { id: 'eventDate', header: 'Evento em', isSortable: true, render: (visit) => formatIsoDate(visit.eventDate) },
  { id: 'guests', header: 'Convidados', isSortable: true, render: (visit) => visit.guests },
  { id: 'occasion', header: 'Ocasião', render: (visit) => describeOccasion(visit) },
  { id: 'visit', header: 'Visita desejada', render: (visit) => describeWish(visit) },
  { id: 'status', header: 'Status', render: (visit) => <Chip tone={STATUS_TONE[visit.status]}>{STATUS_LABEL[visit.status]}</Chip> },
];

type VisitDetailProps = { readonly visit: VisitRequest; readonly isBusy: boolean; readonly onAnswer: (visit: VisitRequest, status: 'confirmed' | 'declined') => void };

function VisitDetail({ visit, isBusy, onAnswer }: VisitDetailProps): ReactNode {
  return (
    <div className="order-detail">
      {visit.message !== '' ? <p>{visit.message}</p> : <p className="muted">Sem mensagem.</p>}
      <p className="muted">Ligue ou chame no WhatsApp para combinar o dia e o horário da visita.</p>
      {visit.status === 'pending' ? (
        <div className="action-row">
          <button type="button" className="btn btn-primary btn-small" disabled={isBusy} onClick={() => onAnswer(visit, 'confirmed')}>Confirmar visita</button>
          <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => onAnswer(visit, 'declined')}>Recusar</button>
        </div>
      ) : null}
    </div>
  );
}

// Panel > Visitas: requests to visit the event space ("Conheça a disponibilidade"), answered by the team.
export function VisitsPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const listQuery = useListQuery({ multiKeys: ['status'], sortableColumns: SORTABLE_COLUMNS });
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const list = useResource(listVisits, []);
  const rows = useMemo(() => {
    const term = listQuery.search.trim().toLowerCase();
    const filtered = (list.data ?? []).filter((visit) => (listQuery.multi.status.length === 0 || listQuery.multi.status.includes(visit.status))
      && (term === '' || `${visit.code} ${visit.guestName} ${visit.guestPhoneFormatted}`.toLowerCase().includes(term)));
    const { sortBy, sortDirection } = listQuery;
    if (sortBy === undefined) return filtered;
    const sign = sortDirection === 'desc' ? -1 : 1;
    const key = (visit: VisitRequest): string | number => (sortBy === 'guests' ? visit.guests : sortBy === 'createdAt' ? visit.createdAt : visit.eventDate);
    return [...filtered].sort((left, right) => (key(left) < key(right) ? -sign : key(left) > key(right) ? sign : 0));
  }, [list.data, listQuery.search, listQuery.multi.status, listQuery.sortBy, listQuery.sortDirection]);

  async function handleAnswer(visit: VisitRequest, status: 'confirmed' | 'declined'): Promise<void> {
    const label = status === 'confirmed' ? 'Confirmar' : 'Recusar';
    const isConfirmed = await confirm({ title: `${label} a visita ${visit.code}?`, message: `Pedido de ${visit.guestName}. Avise a pessoa pelo telefone ou WhatsApp.`, confirmLabel: label, isDestructive: status === 'declined' });
    if (!isConfirmed) return;
    setBusyId(visit.id);
    try {
      await changeVisitStatus(visit.id, status);
      toast.success('Visita atualizada.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <>
      <PageHeader title="Visitas" subtitle="Pedidos de quem quer conhecer o espaço de eventos e ver a disponibilidade de datas." />
      <FilterBar searchId="v-search" searchValue={listQuery.search} searchPlaceholder="Nome, telefone ou código" onSearchChange={listQuery.setSearch} hasActiveFilters={listQuery.hasActiveFilters} onClear={listQuery.clear}>
        <FilterField id="v-status" label="Status"><MultiSelectMenu id="v-status" label="Status" values={listQuery.multi.status} onChange={(next) => listQuery.setMulti('status', next)}
          options={Object.entries(STATUS_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
      </FilterBar>
      {list.isLoading && !list.data ? <LoadingState variant="rows" label="Carregando visitas…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhum pedido de visita" hint="Quando alguém pedir para conhecer o espaço pelo site, o pedido aparece aqui." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Pedidos de visita" columns={COLUMNS} rows={rows} getRowId={(visit) => visit.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort}
          selectedIds={new Set()} onSelectedIdsChange={() => undefined}
          renderDetail={(visit) => <VisitDetail visit={visit} isBusy={busyId === visit.id} onAnswer={(...args) => void handleAnswer(...args)} />}
          renderCard={(visit) => (
            <>
              <div className="order-head"><div><strong>{visit.guestName}</strong><br /><small className="muted">{visit.code} · {visit.guestPhoneFormatted}</small></div><Chip tone={STATUS_TONE[visit.status]}>{STATUS_LABEL[visit.status]}</Chip></div>
              <p>Evento em <strong>{formatIsoDate(visit.eventDate)}</strong> · {visit.guests} convidados · {describeOccasion(visit)}</p>
              <p className="muted">Visita: {describeWish(visit)}</p>
              <VisitDetail visit={visit} isBusy={busyId === visit.id} onAnswer={(...args) => void handleAnswer(...args)} />
            </>
          )} />
      ) : null}
    </>
  );
}
