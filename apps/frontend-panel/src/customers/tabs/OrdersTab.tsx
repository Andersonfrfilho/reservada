// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import type { OrderStatus } from '@/api/types';
import { useListQuery } from '@/hooks/useListQuery';
import { formatCents, formatIsoDate } from '@/lib/format';
import { ORDER_CHANNEL_LABEL, ORDER_STATUS_LABEL, ORDER_STATUS_TONE } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import type { DataTableColumn } from '@/ui/DataTable';
import { FilterField } from '@/ui/FilterBar';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';

import type { RecordOrder } from '../customerRecordApi';
import { RecordList } from '../RecordList';

const SORTABLE_COLUMNS = ['code', 'scheduledFor', 'channel', 'status', 'totalCents'];

function StatusChip({ status }: { readonly status: string }): ReactNode {
  return <Chip tone={ORDER_STATUS_TONE[status as OrderStatus] ?? 'gray'}>{ORDER_STATUS_LABEL[status as OrderStatus] ?? status}</Chip>;
}

const COLUMNS: readonly DataTableColumn<RecordOrder>[] = [
  { id: 'code', header: 'Código', isSortable: true, render: (row) => <strong>{row.code}</strong> },
  { id: 'scheduledFor', header: 'Data e hora', isSortable: true, render: (row) => `${formatIsoDate(row.scheduledFor)} às ${row.scheduledTime}` },
  { id: 'items', header: 'Itens', render: (row) => row.itemsSummary || <span className="muted">—</span> },
  { id: 'channel', header: 'Canal', isSortable: true, render: (row) => ORDER_CHANNEL_LABEL[row.channel as keyof typeof ORDER_CHANNEL_LABEL] ?? row.channel },
  { id: 'status', header: 'Status', isSortable: true, render: (row) => <StatusChip status={row.status} /> },
  { id: 'totalCents', header: 'Total', isSortable: true, render: (row) => formatCents(row.totalCents) },
];

export function OrdersTab({ customerId }: { readonly customerId: string }): ReactNode {
  const navigate = useNavigate();
  const listQuery = useListQuery({ multiKeys: ['status', 'channel'] as const, sortableColumns: SORTABLE_COLUMNS });
  return (
    <RecordList customerId={customerId} tab="orders" label="Pedidos do cliente" listQuery={listQuery} columns={COLUMNS}
      emptyTitle="Nenhum pedido neste telefone" emptyHint="Pedidos antecipados feitos por esta pessoa aparecem aqui."
      onRowOpen={() => navigate('/pedidos')}
      renderCard={(row) => (
        <button type="button" className="clients-card" onClick={() => navigate('/pedidos')}>
          <strong>{row.code} · {formatIsoDate(row.scheduledFor)} às {row.scheduledTime}</strong><span>{row.itemsSummary}</span><StatusChip status={row.status} />
        </button>
      )}
      filters={(
        <>
          <FilterField id="f-record-order-status" label="Status"><MultiSelectMenu id="f-record-order-status" label="Status" values={listQuery.multi.status} onChange={(next) => listQuery.setMulti('status', next)}
            options={Object.entries(ORDER_STATUS_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
          <FilterField id="f-record-channel" label="Canal"><MultiSelectMenu id="f-record-channel" label="Canal" values={listQuery.multi.channel} onChange={(next) => listQuery.setMulti('channel', next)}
            options={Object.entries(ORDER_CHANNEL_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
          <PeriodFilter id="f-record-order-period" label="Data do pedido" period={listQuery.period} onChange={listQuery.setPeriod} />
        </>
      )} />
  );
}
