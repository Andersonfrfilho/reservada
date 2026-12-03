// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { changeReservationStatus, listReservations } from '@/api/reservationsApi';
import type { Reservation, ReservationStatus } from '@/api/types';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useListQuery } from '@/hooks/useListQuery';
import { useRealtime } from '@/hooks/useRealtime';
import { useResource } from '@/hooks/useResource';
import { formatIsoDate } from '@/lib/format';
import { BILLING_LABEL, CHANNEL_LABEL, KIND_LABEL, KIND_TONE, RESERVATION_STATUS_LABEL, RESERVATION_STATUS_TONE } from '@/lib/labels';
import { BatchActionBar } from '@/ui/BatchActionBar';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';
import { ExportMenu } from '@/ui/ExportMenu';
import { FilterBar, FilterField } from '@/ui/FilterBar';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { PageHeader } from '@/ui/PageHeader';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/reservations.css';

import { GuestsCell } from './reservations/GuestsCell';
import { ReservationDetail } from './reservations/ReservationDetail';
import { ReservationForm } from './reservations/ReservationForm';

const SEARCH_DEBOUNCE_MS = 250;
const ACTIVE_STATUSES: readonly ReservationStatus[] = ['pending', 'awaiting_payment', 'payment_confirming', 'confirmed'];
const SORTABLE_COLUMNS = ['code', 'guestName', 'kind', 'checkIn', 'guests', 'channel', 'status'];
const BATCH_ACTIONS: { status: ReservationStatus; label: string; isDestructive: boolean }[] = [
  { status: 'confirmed', label: 'Confirmar', isDestructive: false },
  { status: 'refused', label: 'Recusar', isDestructive: true },
  { status: 'cancelled', label: 'Cancelar', isDestructive: true },
];

function describeDates(row: Reservation): string {
  return `${formatIsoDate(row.checkIn)}${row.checkOut ? ` → ${formatIsoDate(row.checkOut)}` : ''}${row.reservedTime ? ` às ${row.reservedTime}` : ''}`;
}

const COLUMNS: readonly DataTableColumn<Reservation>[] = [
  { id: 'code', header: 'Código', isSortable: true, render: (row) => row.code },
  { id: 'guestName', header: 'Hóspede', isSortable: true, render: (row) => <><strong>{row.guestName}</strong><br /><small className="muted">{row.guestPhoneFormatted}</small>{row.company ? <><br /><Chip tone="peach">Empresa</Chip> <small className="company-name">{row.company.tradeName}</small></> : null}</> },
  { id: 'kind', header: 'Tipo', isSortable: true, render: (row) => <><Chip tone={KIND_TONE[row.kind]}>{KIND_LABEL[row.kind]}</Chip>{row.requestType === 'quote' ? <><br /><small className="muted">Pedido de orçamento</small></> : null}</> },
  { id: 'checkIn', header: 'Datas', isSortable: true, render: describeDates },
  { id: 'guests', header: 'Pessoas', isSortable: true, render: (row) => <GuestsCell row={row} /> },
  { id: 'channel', header: 'Canal', isSortable: true, render: (row) => CHANNEL_LABEL[row.channel] },
  { id: 'status', header: 'Status', isSortable: true, render: (row) => <Chip tone={RESERVATION_STATUS_TONE[row.status]}>{RESERVATION_STATUS_LABEL[row.status]}</Chip> },
];

export function ReservationsPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const listQuery = useListQuery({ multiKeys: ['status', 'channel', 'kind', 'billing'], sortableColumns: SORTABLE_COLUMNS });
  const [openId, setOpenId] = useState<string | undefined>(undefined);
  const [editing, setEditing] = useState<Reservation | 'new' | undefined>(undefined);
  const [refreshToken, setRefreshToken] = useState(0);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const debouncedSearch = useDebouncedValue(listQuery.search, SEARCH_DEBOUNCE_MS);
  // No status chosen = the reservations still in play: cancelled and refused ones leave the list but stay one filter away.
  const apiQuery = { ...listQuery.query, search: debouncedSearch, status: listQuery.multi.status.length > 0 ? listQuery.query['status'] : ACTIVE_STATUSES.join(',') };
  const list = useResource(() => listReservations(apiQuery), [JSON.stringify(apiQuery)]);

  useRealtime((eventName) => {
    if (eventName !== 'reservation') return;
    list.reload();
    setRefreshToken((value) => value + 1);
  });

  function handleSaved(saved: Reservation): void {
    setEditing(undefined);
    list.reload();
    setRefreshToken((value) => value + 1);
    setOpenId(saved.id);
  }

  function codeOf(id: string | undefined): string {
    return list.data?.data.find((row) => row.id === id)?.code ?? 'reserva';
  }

  async function handleBatch(status: ReservationStatus, label: string, isDestructive: boolean): Promise<void> {
    const ids = [...selectedIds];
    if (isDestructive) {
      const isConfirmed = await confirm({ title: `${label} ${ids.length} reserva(s)?`, message: 'A mudança vale para todas as reservas selecionadas. Avise os hóspedes pela conversa, se precisar.', confirmLabel: label });
      if (!isConfirmed) return;
    }
    const results = await Promise.allSettled(ids.map((id) => changeReservationStatus(id, { status })));
    const failures = results.flatMap((result, index) => (result.status === 'rejected' ? [`${codeOf(ids[index])}: ${errorMessage(result.reason)}`] : []));
    if (failures.length === 0) toast.success(`${ids.length} reserva(s) atualizada(s).`);
    else toast.error(`${ids.length - failures.length} atualizada(s); ${failures.length} não puderam mudar — ${failures.join(' · ')}`);
    setSelectedIds(new Set());
    list.reload();
  }

  const rows = list.data?.data ?? [];

  return (
    <>
      <PageHeader title="Reservas" subtitle="Pré-reservas chegam do WhatsApp e do site; a equipe confirma ou recusa." />
      <FilterBar searchId="f-search" searchValue={listQuery.search} searchPlaceholder="Nome, empresa, telefone ou código" onSearchChange={listQuery.setSearch} hasActiveFilters={listQuery.hasActiveFilters} onClear={listQuery.clear} total={list.data?.pagination.total}
        actions={<><ExportMenu area="reservations" query={apiQuery} total={list.data?.pagination.total} pageCount={rows.length} /><button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>Nova reserva</button></>}>
        <FilterField id="f-status" label="Status"><MultiSelectMenu id="f-status" label="Status" emptyLabel="Ativas" values={listQuery.multi.status} onChange={(next) => listQuery.setMulti('status', next)}
          options={Object.entries(RESERVATION_STATUS_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
        <FilterField id="f-channel" label="Canal"><MultiSelectMenu id="f-channel" label="Canal" values={listQuery.multi.channel} onChange={(next) => listQuery.setMulti('channel', next)}
          options={Object.entries(CHANNEL_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
        <FilterField id="f-kind" label="Tipo"><MultiSelectMenu id="f-kind" label="Tipo" values={listQuery.multi.kind} onChange={(next) => listQuery.setMulti('kind', next)}
          options={Object.entries(KIND_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
        <FilterField id="f-billing" label="Reserva em nome de"><MultiSelectMenu id="f-billing" label="Reserva em nome de" values={listQuery.multi.billing} onChange={(next) => listQuery.setMulti('billing', next)}
          options={Object.entries(BILLING_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
        <PeriodFilter id="f-period" label="Entrada" period={listQuery.period} onChange={listQuery.setPeriod} />
      </FilterBar>
      <BatchActionBar selectedCount={selectedIds.size} onClearSelection={() => setSelectedIds(new Set())}>
        {BATCH_ACTIONS.map((action) => <button key={action.status} type="button" className={action.isDestructive ? 'btn btn-secondary btn-small' : 'btn btn-primary btn-small'} onClick={() => void handleBatch(action.status, action.label, action.isDestructive)}>{action.label}</button>)}
      </BatchActionBar>
      {list.isLoading && !list.data ? <LoadingState label="Carregando reservas…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhuma reserva encontrada" hint="Ajuste os filtros ou crie uma reserva pelo botão Nova reserva." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Reservas" columns={COLUMNS} rows={rows} getRowId={(row) => row.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort}
          selectedIds={selectedIds} onSelectedIdsChange={setSelectedIds} onRowOpen={(row) => setOpenId(row.id)}
          renderCard={(row) => (
            <button type="button" className="res-card" onClick={() => setOpenId(row.id)}>
              <span className="row"><strong>{row.guestName}</strong><Chip tone={KIND_TONE[row.kind]}>{KIND_LABEL[row.kind]}</Chip><Chip tone={RESERVATION_STATUS_TONE[row.status]}>{RESERVATION_STATUS_LABEL[row.status]}</Chip></span>
              <span className="muted">{row.code}{row.requestType === 'quote' ? ' · orçamento' : ''} · {CHANNEL_LABEL[row.channel]}{row.company ? ` · ${row.company.tradeName}` : ''}</span>
              <span>{describeDates(row)} · <GuestsCell row={row} suffix=" pessoas" /></span>
            </button>
          )} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} /> : null}
      {openId && !editing ? <ReservationDetail reservationId={openId} refreshToken={refreshToken} onClose={() => setOpenId(undefined)} onChanged={list.reload} onEdit={() => { const current = rows.find((row) => row.id === openId); if (current) setEditing(current); }} /> : null}
      {editing ? <ReservationForm {...(editing === 'new' ? {} : { reservation: editing })} onClose={() => setEditing(undefined)} onSaved={handleSaved} /> : null}
    </>
  );
}
