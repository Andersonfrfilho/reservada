// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { errorMessage } from '@/api/http';
import { changeOrderStatus, confirmOrderPreparation, listOrders } from '@/api/reservationsApi';
import type { AdvanceOrder, OrderStatus } from '@/api/types';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useListQuery } from '@/hooks/useListQuery';
import { useRealtime } from '@/hooks/useRealtime';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatDateTime, formatIsoDate } from '@/lib/format';
import { ORDER_CHANNEL_LABEL, ORDER_PAYMENT_LABEL, ORDER_PAYMENT_METHOD_LABEL, ORDER_PAYMENT_TONE, ORDER_STATUS_LABEL, ORDER_STATUS_TONE } from '@/lib/labels';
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

import '@/styles/catalog.css';

const ORDER_ACTIONS: { status: OrderStatus; label: string; from: OrderStatus[]; isDestructive: boolean }[] = [
  { status: 'confirmed', label: 'Confirmar', from: ['pending'], isDestructive: false },
  { status: 'delivered', label: 'Entregue', from: ['confirmed'], isDestructive: false },
  { status: 'cancelled', label: 'Cancelar', from: ['pending', 'confirmed'], isDestructive: true },
];
const BATCH_ACTIONS = ORDER_ACTIONS.filter((action) => action.status !== 'delivered');
const SEARCH_DEBOUNCE_MS = 250;
const SORTABLE_COLUMNS = ['code', 'customerName', 'scheduledFor', 'people', 'totalCents', 'channel', 'status'];

// The payment chip: where the order's money stands, with the way when it was paid online.
function PaymentChip({ order }: { order: AdvanceOrder }): ReactNode {
  const { status, method } = order.payment;
  return <Chip tone={ORDER_PAYMENT_TONE[status]}>{ORDER_PAYMENT_LABEL[status]}{status === 'paid' && method ? ` · ${ORDER_PAYMENT_METHOD_LABEL[method] ?? method}` : ''}</Chip>;
}

const COLUMNS: readonly DataTableColumn<AdvanceOrder>[] = [
  { id: 'code', header: 'Código', isSortable: true, render: (order) => order.code },
  { id: 'customerName', header: 'Cliente', isSortable: true, render: (order) => <><strong>{order.customerName}</strong><br /><small className="muted">{order.contactPhoneFormatted}</small></> },
  { id: 'scheduledFor', header: 'Para quando', isSortable: true, render: (order) => `${formatIsoDate(order.scheduledFor)} às ${order.scheduledTime}` },
  { id: 'people', header: 'Pessoas', isSortable: true, render: (order) => order.people },
  { id: 'totalCents', header: 'Total', isSortable: true, render: (order) => formatCents(order.totalCents) },
  { id: 'channel', header: 'Canal', isSortable: true, render: (order) => <Chip tone={order.channel === 'site' ? 'teal' : 'peach'}>{ORDER_CHANNEL_LABEL[order.channel]}</Chip> },
  { id: 'payment', header: 'Pagamento', render: (order) => <PaymentChip order={order} /> },
  { id: 'status', header: 'Status', isSortable: true, render: (order) => <Chip tone={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Chip> },
];

function OrderDetail({ order, busyId, onAction, onPrepare }: { order: AdvanceOrder; busyId: string | undefined;
  onAction: (order: AdvanceOrder, status: OrderStatus, label: string, isDestructive: boolean) => void;
  onPrepare: (order: AdvanceOrder) => void;
}): ReactNode {
  return (
    <div className="order-detail">
      <ul className="order-items">
        {order.items.map((item) => <li key={item.name}><span>{item.quantity}× {item.name}{item.minimumAge ? <> <Chip tone="red">+{item.minimumAge}</Chip></> : null}{item.note ? <small className="muted"> · {item.note}</small> : null}</span><span>{formatCents(item.unitPriceCents * item.quantity)}</span></li>)}
      </ul>
      <div className="order-total"><span>Total</span><span>{formatCents(order.totalCents)}</span></div>
      <p className="muted">Pagamento: <PaymentChip order={order} />{order.payment.status === 'awaiting_payment' ? ' O cliente escolheu pagar online e o dinheiro ainda não caiu.' : ''}{order.payment.paidAt ? ` Recebido em ${new Date(order.payment.paidAt).toLocaleString('pt-BR')}.` : ''}</p>
      {order.notes ? <p className="muted">Obs.: {order.notes}</p> : null}
      {order.items.some((item) => item.minimumAge) ? <p className="muted">{order.customerAge === null ? 'Idade de quem pediu: não informada.' : `Idade de quem pediu: ${order.customerAge} anos.`}</p> : null}
      {order.preparedAt ? <p className="muted">Preparo registrado em {formatDateTime(order.preparedAt)}.</p> : null}
      <div className="action-row">
        {order.status === 'confirmed' && !order.preparedAt ? <button type="button" className="btn btn-secondary btn-small" disabled={busyId === order.id}
          onClick={() => onPrepare(order)}>Confirmar preparo</button> : null}
        {ORDER_ACTIONS.filter((action) => action.from.includes(order.status)).map((action) => (
          <button key={action.status} type="button" className={action.isDestructive ? 'btn btn-secondary btn-small' : 'btn btn-primary btn-small'} disabled={busyId === order.id} onClick={() => onAction(order, action.status, action.label, action.isDestructive)}>{action.label}</button>
        ))}
        {order.reservationCode ? <Link className="btn btn-secondary btn-small" to={`/reservas?q=${order.reservationCode}`}>Reserva {order.reservationCode}</Link> : null}
        {order.conversationId ? <Link className="btn btn-secondary btn-small" to={`/conversas/${order.conversationId}`}>Ver conversa</Link> : null}
      </div>
    </div>
  );
}

export function OrdersPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const listQuery = useListQuery({ multiKeys: ['status', 'channel'], sortableColumns: SORTABLE_COLUMNS });
  const debouncedSearch = useDebouncedValue(listQuery.search, SEARCH_DEBOUNCE_MS);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const apiQuery = { ...listQuery.query, search: debouncedSearch };
  const list = useResource(() => listOrders(apiQuery), [JSON.stringify(apiQuery)]);
  useRealtime((eventName) => { if (eventName === 'order') list.reload(); });
  const rows = list.data?.data ?? [];

  async function handleAction(order: AdvanceOrder, nextStatus: OrderStatus, label: string, isDestructive: boolean): Promise<void> {
    if (isDestructive) {
      const prepared = order.preparedAt ? ' O consumo registrado no preparo será mantido no estoque.' : '';
      const isConfirmed = await confirm({ title: `${label} o pedido ${order.code}?`, message: `Pedido de ${order.customerName}.${order.payment.status === 'paid' && nextStatus === 'cancelled' ? ' Este pedido foi pago online: estorne o valor em Pagamentos depois de cancelar.' : ''}${prepared} Avise o cliente pela conversa, se precisar.`, confirmLabel: label });
      if (!isConfirmed) return;
    }
    if (nextStatus === 'delivered' && !order.preparedAt) {
      const isConfirmed = await confirm({ title: `Marcar ${order.code} como entregue?`, message: 'A entrega também registra o preparo e baixa do depósito os insumos vinculados das fichas técnicas.', confirmLabel: 'Marcar entregue' });
      if (!isConfirmed) return;
    }
    setBusyId(order.id);
    try {
      await changeOrderStatus(order.id, nextStatus);
      toast.success('Pedido atualizado.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handlePrepare(order: AdvanceOrder): Promise<void> {
    const isConfirmed = await confirm({ title: `Confirmar preparo de ${order.code}?`, message: 'Os ingredientes vinculados dos pratos e acompanhamentos pedidos serão baixados do depósito.', confirmLabel: 'Confirmar preparo' });
    if (!isConfirmed) return;
    setBusyId(order.id);
    try {
      await confirmOrderPreparation(order.id);
      toast.success('Preparo registrado.');
      list.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleBatch(nextStatus: OrderStatus, label: string, isDestructive: boolean): Promise<void> {
    const ids = [...selectedIds];
    if (isDestructive) {
      const isConfirmed = await confirm({ title: `${label} ${ids.length} pedido(s)?`, message: 'A mudança vale para todos os pedidos selecionados. Avise os clientes pela conversa, se precisar.', confirmLabel: label });
      if (!isConfirmed) return;
    }
    const results = await Promise.allSettled(ids.map((id) => changeOrderStatus(id, nextStatus)));
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed === 0) toast.success(`${ids.length} pedido(s) atualizado(s).`);
    else toast.error(`${ids.length - failed} atualizado(s); ${failed} não puderam mudar de status.`);
    setSelectedIds(new Set());
    list.reload();
  }

  return (
    <>
      <PageHeader title="Pedidos antecipados" subtitle="Pedidos antecipados do restaurante, pelo robô no WhatsApp e pelo site. O pagamento é no estabelecimento, ou online (Pix ou cartão) quando o hóspede escolhe pagar pelo site." />
      <FilterBar searchId="o-search" searchValue={listQuery.search} searchPlaceholder="Nome, telefone ou código" onSearchChange={listQuery.setSearch} hasActiveFilters={listQuery.hasActiveFilters} onClear={listQuery.clear} total={list.data?.pagination.total}
        actions={<ExportMenu area="orders" query={apiQuery} total={list.data?.pagination.total} pageCount={rows.length} />}>
        <FilterField id="o-status" label="Status"><MultiSelectMenu id="o-status" label="Status" values={listQuery.multi.status} onChange={(next) => listQuery.setMulti('status', next)}
          options={Object.entries(ORDER_STATUS_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
        <FilterField id="o-channel" label="Canal"><MultiSelectMenu id="o-channel" label="Canal" values={listQuery.multi.channel} onChange={(next) => listQuery.setMulti('channel', next)}
          options={Object.entries(ORDER_CHANNEL_LABEL).map(([id, label]) => ({ id, label }))} /></FilterField>
        <PeriodFilter id="o-period" label="Data do pedido" period={listQuery.period} onChange={listQuery.setPeriod} />
      </FilterBar>
      <BatchActionBar selectedCount={selectedIds.size} onClearSelection={() => setSelectedIds(new Set())}>
        {BATCH_ACTIONS.map((action) => <button key={action.status} type="button" className={action.isDestructive ? 'btn btn-secondary btn-small' : 'btn btn-primary btn-small'} onClick={() => void handleBatch(action.status, action.label, action.isDestructive)}>{action.label} selecionados</button>)}
      </BatchActionBar>
      {list.isLoading && !list.data ? <LoadingState variant="rows" label="Carregando pedidos…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhum pedido por aqui" hint="Quando alguém pedir antecipado pelo robô, o pedido aparece nesta tela." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Pedidos antecipados" columns={COLUMNS} rows={rows} getRowId={(order) => order.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort}
          selectedIds={selectedIds} onSelectedIdsChange={setSelectedIds}
          renderDetail={(order) => <OrderDetail order={order} busyId={busyId} onAction={(...args) => void handleAction(...args)} onPrepare={(item) => void handlePrepare(item)} />}
          renderCard={(order) => (
            <>
              <div className="order-head"><div><strong>{order.customerName}</strong><br /><small className="muted">{order.code} · {order.contactPhoneFormatted}</small></div><Chip tone={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Chip></div>
              <p><PaymentChip order={order} /></p>
              <p>Para <strong>{formatIsoDate(order.scheduledFor)}</strong> às <strong>{order.scheduledTime}</strong> · {order.people} {order.people === 1 ? 'pessoa' : 'pessoas'} · {formatCents(order.totalCents)}</p>
              <OrderDetail order={order} busyId={busyId} onAction={(...args) => void handleAction(...args)} onPrepare={(item) => void handlePrepare(item)} />
            </>
          )} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} /> : null}
    </>
  );
}
