// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { GuestReservation } from '../api/types';
import { t } from '../i18n/messages';
import { formatDate } from '../lib/format';
import { describePartyDraft, partyFromReservation } from '../lib/party';

type ListState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly items: readonly GuestReservation[] };

const KIND_LABEL_KEYS = { lodging: 'account.reservations.kind.lodging', event: 'account.reservations.kind.event', restaurant: 'account.reservations.kind.restaurant' } as const;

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

  if (state.status === 'loading') return <p className="state-message" role="status">{t('account.reservations.loading')}</p>;
  if (state.status === 'error') return <p className="notice notice-error" role="alert">{state.message}</p>;
  if (state.items.length === 0) {
    return (
      <div className="empty-state">
        <p>{t('account.reservations.empty')}</p>
        <Link className="btn btn-primary" to={{ pathname: '/', search: window.location.search }}>{t('account.reservations.makeRequest')}</Link>
      </div>
    );
  }
  return (
    <ul className="reservation-list">
      {state.items.map((item) => (
        <li key={item.code} className="reservation-item">
          <div className="reservation-head">
            <strong className="reservation-code-small">{item.code}</strong>
            <span className={`status-chip status-${item.status}`} data-tip={t(`showcase.stays.statusHint.${item.status}`)}>{t(`showcase.stays.status.${item.status}`)}</span>
          </div>
          <p>{t(KIND_LABEL_KEYS[item.kind])}{item.packageName !== null && ` · ${item.packageName}`}</p>
          <p className="reservation-meta">
            {formatDate(item.checkIn)}{item.reservedTime !== null && ` ${t('account.reservations.at', { time: item.reservedTime })}`}
            {item.checkOut !== null && item.checkOut !== item.checkIn && ` ${t('account.reservations.until', { date: formatDate(item.checkOut) })}`}
            {` · ${describePartyDraft(partyFromReservation(item), t)}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
