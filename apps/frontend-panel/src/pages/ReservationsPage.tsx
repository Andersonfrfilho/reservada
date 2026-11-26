// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { listReservations } from '@/api/reservationsApi';
import type { Reservation } from '@/api/types';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { useRealtime } from '@/hooks/useRealtime';
import { useResource } from '@/hooks/useResource';
import { formatIsoDate } from '@/lib/format';
import { CHANNEL_LABEL, KIND_LABEL, RESERVATION_STATUS_LABEL, RESERVATION_STATUS_TONE } from '@/lib/labels';
import { Chip } from '@/ui/Chip';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';
import { normalizeIsoDate } from '@/ui/dateRange/periodHelpers';
import { PageHeader } from '@/ui/PageHeader';
import { SelectMenu } from '@/ui/SelectMenu';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

import '@/styles/reservations.css';

import { ReservationDetail } from './reservations/ReservationDetail';
import { ReservationForm } from './reservations/ReservationForm';

const SEARCH_DEBOUNCE_MS = 250;

export function ReservationsPage(): ReactNode {
  const { values, update } = useUrlFilters(['status', 'channel', 'q', 'from', 'to', 'page']);
  const { status, channel, q: search } = values;
  const period = { from: normalizeIsoDate(values.from), to: normalizeIsoDate(values.to) };
  const page = Math.max(Number.parseInt(values.page, 10) || 1, 1);
  const [openId, setOpenId] = useState<string | undefined>(undefined);
  const [editing, setEditing] = useState<Reservation | 'new' | undefined>(undefined);
  const [refreshToken, setRefreshToken] = useState(0);
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const list = useResource(() => listReservations({ status, channel, search: debouncedSearch, ...period, page }), [status, channel, debouncedSearch, period.from, period.to, page]);

  useRealtime((eventName) => {
    if (eventName !== 'reservation') return;
    list.reload();
    setRefreshToken((value) => value + 1);
  });

  function handleFilter(patch: Partial<Record<'status' | 'channel' | 'q' | 'from' | 'to', string>>): void {
    update({ ...patch, page: '' });
  }

  function handleSaved(saved: Reservation): void {
    setEditing(undefined);
    list.reload();
    setRefreshToken((value) => value + 1);
    setOpenId(saved.id);
  }

  const rows = list.data?.data ?? [];

  return (
    <>
      <PageHeader title="Reservas" subtitle="Pré-reservas chegam do WhatsApp e do site; a equipe confirma ou recusa." actions={<button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>Nova reserva</button>} />
      <div className="filters">
        <div className="field"><label htmlFor="f-status">Status</label>
          <SelectMenu id="f-status" label="Status" value={status} onChange={(next) => handleFilter({ status: next })}
            options={[{ id: '', label: 'Todos' }, ...Object.entries(RESERVATION_STATUS_LABEL).map(([id, label]) => ({ id, label }))]} /></div>
        <div className="field"><label htmlFor="f-channel">Canal</label>
          <SelectMenu id="f-channel" label="Canal" value={channel} onChange={(next) => handleFilter({ channel: next })}
            options={[{ id: '', label: 'Todos' }, ...Object.entries(CHANNEL_LABEL).map(([id, label]) => ({ id, label }))]} /></div>
        <PeriodFilter id="f-period" label="Entrada" period={period} onChange={handleFilter} />
        <div className="field"><label htmlFor="f-search">Buscar</label>
          <input id="f-search" type="search" placeholder="Nome, telefone ou código" value={search} onChange={(event) => handleFilter({ q: event.target.value })} /></div>
      </div>
      {list.isLoading && !list.data ? <LoadingState label="Carregando reservas…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nenhuma reserva encontrada" hint="Ajuste os filtros ou crie uma reserva pelo botão acima." /> : null}
      {rows.length > 0 ? (
        <>
          <div className="table-wrap res-table">
            <table className="data">
              <thead><tr><th>Código</th><th>Hóspede</th><th>Tipo</th><th>Datas</th><th>Pessoas</th><th>Canal</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="is-clickable" onClick={() => setOpenId(row.id)}>
                    <td><button type="button" className="btn btn-small btn-secondary" onClick={() => setOpenId(row.id)}>{row.code}</button></td>
                    <td><strong>{row.guestName}</strong><br /><small className="muted">{row.guestPhoneFormatted}</small></td>
                    <td>{KIND_LABEL[row.kind]}{row.requestType === 'quote' ? <><br /><small className="muted">Pedido de orçamento</small></> : null}</td>
                    <td>{formatIsoDate(row.checkIn)}{row.checkOut ? ` → ${formatIsoDate(row.checkOut)}` : ''}</td>
                    <td>{row.guests}</td>
                    <td>{CHANNEL_LABEL[row.channel]}</td>
                    <td><Chip tone={RESERVATION_STATUS_TONE[row.status]}>{RESERVATION_STATUS_LABEL[row.status]}</Chip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="res-cards">
            {rows.map((row) => (
              <button key={row.id} type="button" className="res-card" onClick={() => setOpenId(row.id)}>
                <span className="row"><strong>{row.guestName}</strong><Chip tone={RESERVATION_STATUS_TONE[row.status]}>{RESERVATION_STATUS_LABEL[row.status]}</Chip></span>
                <span className="muted">{row.code} · {KIND_LABEL[row.kind]}{row.requestType === 'quote' ? ' (orçamento)' : ''} · {CHANNEL_LABEL[row.channel]}</span>
                <span>{formatIsoDate(row.checkIn)}{row.checkOut ? ` → ${formatIsoDate(row.checkOut)}` : ''} · {row.guests} pessoas</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={(next) => update({ page: next > 1 ? String(next) : '' })} /> : null}
      {openId && !editing ? <ReservationDetail reservationId={openId} refreshToken={refreshToken} onClose={() => setOpenId(undefined)} onChanged={list.reload} onEdit={() => { const current = rows.find((row) => row.id === openId); if (current) setEditing(current); }} /> : null}
      {editing ? <ReservationForm {...(editing === 'new' ? {} : { reservation: editing })} onClose={() => setEditing(undefined)} onSaved={handleSaved} /> : null}
    </>
  );
}
