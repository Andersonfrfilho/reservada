// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { GuestReservation } from '../api/types';
import { formatDate } from '../lib/format';
import { describePartyDraft, partyFromReservation } from '../lib/party';

type ListState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly items: readonly GuestReservation[] };

const KIND_LABELS = { lodging: 'Hospedagem', event: 'Evento', restaurant: 'Mesa no restaurante' } as const;

export function ReservationList(): ReactNode {
  const [state, setState] = useState<ListState>({ status: 'loading' });

  useEffect(() => {
    let isActive = true;
    publicApi
      .fetchGuestReservations()
      .then((items) => {
        if (isActive) setState({ status: 'ready', items });
      })
      .catch((error: unknown) => {
        if (isActive) setState({ status: 'error', message: describeError(error) });
      });
    return () => {
      isActive = false;
    };
  }, []);

  if (state.status === 'loading') return <p className="state-message" role="status">Carregando suas reservas…</p>;
  if (state.status === 'error') return <p className="notice notice-error" role="alert">{state.message}</p>;
  if (state.items.length === 0) {
    return (
      <div className="empty-state">
        <p>Você ainda não tem pedidos de reserva.</p>
        <Link className="btn btn-primary" to={{ pathname: '/', search: window.location.search }}>Fazer um pedido de reserva</Link>
      </div>
    );
  }
  return (
    <ul className="reservation-list">
      {state.items.map((item) => (
        <li key={item.code} className="reservation-item">
          <div className="reservation-head">
            <strong className="reservation-code-small">{item.code}</strong>
            <span className={`status-chip status-${item.status}`}>{item.statusLabel}</span>
          </div>
          <p>{KIND_LABELS[item.kind]}{item.packageName !== null && ` · ${item.packageName}`}</p>
          <p className="reservation-meta">
            {formatDate(item.checkIn)}{item.reservedTime !== null && ` às ${item.reservedTime}`}
            {item.checkOut !== null && item.checkOut !== item.checkIn && ` a ${formatDate(item.checkOut)}`}
            {` · ${describePartyDraft(partyFromReservation(item))}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
