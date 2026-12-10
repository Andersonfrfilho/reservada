// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import type { ReservationStatus } from '@/api/types';
import { useListQuery } from '@/hooks/useListQuery';
import { formatCents, formatIsoDate } from '@/lib/format';
import { KIND_LABEL, KIND_TONE, RESERVATION_STATUS_LABEL } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import { ReservationStatusChip } from '@/ui/ReservationStatusChip';
import type { DataTableColumn } from '@/ui/DataTable';
import { FilterField } from '@/ui/FilterBar';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';

import type { RecordReservation } from '../customerRecordApi';
import { RecordList } from '../RecordList';

const SORTABLE_COLUMNS = ['code', 'kind', 'checkIn', 'guests', 'status'];
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function withWeekday(isoDate: string): string {
  const weekday = WEEKDAYS[new Date(`${isoDate}T12:00:00Z`).getUTCDay()] ?? '';
  return `${weekday}, ${formatIsoDate(isoDate)}`;
}

function describeDates(row: RecordReservation): string {
  return row.checkOut && row.checkOut !== row.checkIn ? `${withWeekday(row.checkIn)} → ${withWeekday(row.checkOut)}` : withWeekday(row.checkIn);
}

function describeKind(row: RecordReservation): ReactNode {
  return <>{row.packageName ?? KIND_LABEL[row.kind]}<br /><Chip tone={KIND_TONE[row.kind]}>{KIND_LABEL[row.kind]}</Chip>{row.requestType === 'quote' ? <small className="muted"> · orçamento</small> : null}{row.companyTradeName ? <><br /><Chip tone="peach">Empresa</Chip> <small className="company-name">{row.companyTradeName}</small></> : null}</>;
}

function describeValue(row: RecordReservation): ReactNode {
  return row.estimatedCents === null ? <span className="muted">—</span> : formatCents(row.estimatedCents);
}

function StatusChip({ status }: { readonly status: string }): ReactNode {
  if (!(status in RESERVATION_STATUS_LABEL)) return <Chip tone="gray">{status}</Chip>;
  return <ReservationStatusChip status={status as ReservationStatus} />;
}

const COLUMNS: readonly DataTableColumn<RecordReservation>[] = [
  { id: 'code', header: 'Código', isSortable: true, render: (row) => <strong>{row.code}</strong> },
  { id: 'kind', header: 'Tipo e pacote', isSortable: true, render: describeKind },
  { id: 'checkIn', header: 'Datas', isSortable: true, render: describeDates },
  { id: 'guests', header: 'Pessoas', isSortable: true, render: (row) => row.guests },
  { id: 'status', header: 'Status', isSortable: true, render: (row) => <StatusChip status={row.status} /> },
  { id: 'estimate', header: 'Valor estimado', render: describeValue },
];

export function ReservationsTab({ customerId }: { readonly customerId: string }): ReactNode {
  const navigate = useNavigate();
  const listQuery = useListQuery({ multiKeys: ['status', 'kind'] as const, sortableColumns: SORTABLE_COLUMNS });
  return (
    <RecordList customerId={customerId} tab="reservations" label="Reservas do cliente" listQuery={listQuery} columns={COLUMNS}
      emptyTitle="Nenhuma reserva neste telefone" emptyHint="Quando esta pessoa reservar, a reserva aparece aqui."
      onRowOpen={(row) => navigate(`/reservas?q=${encodeURIComponent(row.code)}`)}
      renderCard={(row) => (
        <button type="button" className="clients-card" onClick={() => navigate(`/reservas?q=${encodeURIComponent(row.code)}`)}>
          <strong>{row.code}</strong><span>{describeDates(row)}</span><span>{describeKind(row)}</span><StatusChip status={row.status} />
        </button>
      )}
      filters={(
        <>
          <FilterField id="f-record-status" label="Status"><MultiSelectMenu id="f-record-status" label="Status" values={listQuery.multi.status} onChange={(next) => listQuery.setMulti('status', next)}
            options={Object.entries(RESERVATION_STATUS_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
          <FilterField id="f-record-kind" label="Tipo"><MultiSelectMenu id="f-record-kind" label="Tipo" values={listQuery.multi.kind} onChange={(next) => listQuery.setMulti('kind', next)}
            options={Object.entries(KIND_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
          <PeriodFilter id="f-record-period" label="Entrada" period={listQuery.period} onChange={listQuery.setPeriod} />
        </>
      )} />
  );
}
