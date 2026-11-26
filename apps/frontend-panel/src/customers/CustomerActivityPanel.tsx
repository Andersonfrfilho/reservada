// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useResource } from '@/hooks/useResource';
import { formatCents, formatDateTime, formatIsoDate } from '@/lib/format';
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE, RESERVATION_STATUS_LABEL, RESERVATION_STATUS_TONE } from '@/lib/labels';
import type { OrderStatus, ReservationStatus } from '@/api/types';
import { Chip } from '@/ui/Chip';
import { ErrorState, LoadingState } from '@/ui/StateViews';

import { fetchCustomerActivity } from './customersApi';

type CustomerActivityPanelProps = { customerId: string; onOpenConversation: (conversationId: string) => void };

// Reservations, orders and conversations of the same phone (canonical, with or without the ninth digit), next to the SDK ficha.
export function CustomerActivityPanel({ customerId, onOpenConversation }: CustomerActivityPanelProps): ReactNode {
  const activity = useResource(() => fetchCustomerActivity(customerId), [customerId]);
  if (activity.isLoading && !activity.data) return <LoadingState label="Carregando histórico…" />;
  if (activity.error && !activity.data) return <ErrorState message={activity.error} onRetry={activity.reload} />;
  const data = activity.data;
  if (!data) return null;
  return (
    <aside className="card clients-activity" aria-label="Histórico do cliente">
      <section>
        <h3>Reservas</h3>
        {data.reservations.length === 0 ? <p className="muted">Nenhuma reserva neste telefone.</p> : (
          <ul className="clients-activity-list">
            {data.reservations.map((reservation) => (
              <li key={reservation.id}>
                <Link to={`/reservas?q=${encodeURIComponent(reservation.code)}`}>{reservation.code}</Link>
                <span>{reservation.packageName ?? 'Reserva'} · {formatIsoDate(reservation.checkIn)}{reservation.checkOut ? ` → ${formatIsoDate(reservation.checkOut)}` : ''}</span>
                <Chip tone={RESERVATION_STATUS_TONE[reservation.status as ReservationStatus] ?? 'gray'}>{RESERVATION_STATUS_LABEL[reservation.status as ReservationStatus] ?? reservation.status}</Chip>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>Pedidos</h3>
        {data.orders.length === 0 ? <p className="muted">Nenhum pedido neste telefone.</p> : (
          <ul className="clients-activity-list">
            {data.orders.map((order) => (
              <li key={order.id}>
                <Link to="/pedidos">{order.code}</Link>
                <span>{formatIsoDate(order.scheduledFor)} · {formatCents(order.totalCents)}</span>
                <Chip tone={ORDER_STATUS_TONE[order.status as OrderStatus] ?? 'gray'}>{ORDER_STATUS_LABEL[order.status as OrderStatus] ?? order.status}</Chip>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>Conversas</h3>
        {data.conversations.length === 0 ? <p className="muted">Nenhuma conversa neste telefone.</p> : (
          <ul className="clients-activity-list">
            {data.conversations.map((conversation) => (
              <li key={conversation.id}>
                <button type="button" className="btn btn-small btn-secondary" onClick={() => onOpenConversation(conversation.id)}>Abrir conversa</button>
                <span>Última atividade {formatDateTime(conversation.lastActivity)}</span>
                <Chip tone={conversation.mode === 'human' ? 'teal' : 'gray'}>{conversation.mode === 'human' ? 'Com a equipe' : 'Robô'}</Chip>
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.siteAccount ? (
        <section>
          <h3>Conta no site</h3>
          <p className="muted">Criada em {formatDateTime(data.siteAccount.createdAt)}{data.siteAccount.cpf ? <> · CPF <span className="clients-cpf">{data.siteAccount.cpf}</span></> : null}</p>
        </section>
      ) : null}
    </aside>
  );
}
