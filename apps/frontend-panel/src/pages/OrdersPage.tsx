// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { errorMessage } from '@/api/http';
import { changeOrderStatus, listOrders } from '@/api/reservationsApi';
import type { AdvanceOrder, OrderStatus } from '@/api/types';
import { useRealtime } from '@/hooks/useRealtime';
import { useResource } from '@/hooks/useResource';
import { formatCents, formatIsoDate } from '@/lib/format';
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE } from '@/lib/labels';
import { SingleDatePicker } from '@/ui/dateRange/SingleDatePicker';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { PageHeader } from '@/ui/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/catalog.css';

const ORDER_ACTIONS: { status: OrderStatus; label: string; from: OrderStatus[]; isDestructive: boolean }[] = [
  { status: 'confirmed', label: 'Confirmar', from: ['pending'], isDestructive: false },
  { status: 'delivered', label: 'Entregue', from: ['confirmed'], isDestructive: false },
  { status: 'cancelled', label: 'Cancelar', from: ['pending', 'confirmed'], isDestructive: true },
];

export function OrdersPage(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const list = useResource(() => listOrders({ status, date }), [status, date]);
  useRealtime((eventName) => { if (eventName === 'order') list.reload(); });

  async function handleAction(order: AdvanceOrder, nextStatus: OrderStatus, label: string, isDestructive: boolean): Promise<void> {
    if (isDestructive) {
      const isConfirmed = await confirm({ title: `${label} o pedido ${order.code}?`, message: `Pedido de ${order.customerName}. Avise o cliente pela conversa, se precisar.`, confirmLabel: label });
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

  return (
    <>
      <PageHeader title="Pedidos antecipados" subtitle="Pedidos do restaurante feitos pelo WhatsApp. O pagamento é feito no estabelecimento." />
      <div className="filters">
        <div className="field"><label htmlFor="o-status">Status</label>
          <select id="o-status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Todos</option>
            {Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></div>
        <div className="field"><label htmlFor="o-date">Data do pedido</label><SingleDatePicker id="o-date" value={date} onChange={setDate} isPastAllowed placeholder="Todas as datas" /></div>
      </div>
      {list.isLoading && !list.data ? <LoadingState label="Carregando pedidos…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data?.length === 0 ? <EmptyState title="Nenhum pedido por aqui" hint="Quando alguém pedir antecipado pelo robô, o pedido aparece nesta tela." /> : null}
      <div className="order-list">
        {list.data?.map((order) => (
          <article key={order.id} className="card order-card">
            <div className="order-head">
              <div><strong>{order.customerName}</strong><br /><small className="muted">{order.code} · {order.contactPhoneFormatted}</small></div>
              <Chip tone={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Chip>
            </div>
            <p>Para <strong>{formatIsoDate(order.scheduledFor)}</strong> às <strong>{order.scheduledTime}</strong> · {order.people} {order.people === 1 ? 'pessoa' : 'pessoas'}</p>
            <ul className="order-items">
              {order.items.map((item) => <li key={item.name}><span>{item.quantity}× {item.name}</span><span>{formatCents(item.unitPriceCents * item.quantity)}</span></li>)}
            </ul>
            <div className="order-total"><span>Total</span><span>{formatCents(order.totalCents)}</span></div>
            {order.notes ? <p className="muted">Obs.: {order.notes}</p> : null}
            <div className="action-row">
              {ORDER_ACTIONS.filter((action) => action.from.includes(order.status)).map((action) => (
                <button key={action.status} type="button" className={action.isDestructive ? 'btn btn-secondary btn-small' : 'btn btn-primary btn-small'} disabled={busyId === order.id} onClick={() => void handleAction(order, action.status, action.label, action.isDestructive)}>{action.label}</button>
              ))}
              {order.conversationId ? <Link className="btn btn-secondary btn-small" to={`/conversas/${order.conversationId}`}>Ver conversa</Link> : null}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
