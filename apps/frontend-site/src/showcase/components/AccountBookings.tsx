// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation, ReservationStatus } from '../../api/types';
import { useSiteIdentity } from '../../context/SiteContext';
import { describeCountdown } from '../../lib/stayCountdown';
import { downloadStayIcs } from '../../lib/downloadStayIcs';
import { useShowcase } from '../ShowcaseContext';
import { formatGuestsLabel, formatRangeLabel, parseIso } from '../stayDates';
import { useSiteLocation } from '../hooks/useSiteLocation';
import { Icon } from './Icon';

type ListState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly items: readonly GuestReservation[] };

const STATUS_STYLE: Readonly<Record<ReservationStatus, { readonly className: string; readonly icon: string }>> = {
  pending: { className: 'is-pending', icon: 'clock' },
  confirmed: { className: 'is-confirmed', icon: 'check-circle' },
  refused: { className: 'is-cancelled', icon: 'x-circle' },
  cancelled: { className: 'is-cancelled', icon: 'x-circle' },
};
const UPCOMING: readonly ReservationStatus[] = ['pending', 'confirmed'];
const FALLBACK_PHOTO = `${import.meta.env.BASE_URL}photos/vista-aerea.webp`;

function StayCard({ item, photo, isHero }: { readonly item: GuestReservation; readonly photo: string; readonly isHero: boolean }): ReactNode {
  const location = useSiteLocation();
  const { name, cityLabel } = useSiteIdentity();
  const style = STATUS_STYLE[item.status];
  const checkIn = parseIso(item.checkIn);
  const checkOut = item.checkOut === null ? undefined : parseIso(item.checkOut);
  const countdown = UPCOMING.includes(item.status) ? describeCountdown({ checkIn: item.checkIn, checkOut: item.checkOut, now: new Date() }) : undefined;
  const title = item.packageName ?? (item.kind === 'event' ? 'Pedido de evento' : 'Pedido de hospedagem');
  return (
    <article className={isHero ? 'stay-card is-hero' : 'stay-card'}>
      <img src={photo} alt="" loading="lazy" decoding="async" width="480" height="320" />
      <div className="stay-body">
        <div className="stay-top"><h3>{title}</h3><span className={`status-chip ${style.className}`}><Icon name={style.icon} />{item.statusLabel}</span></div>
        {checkIn !== undefined && <p className="stay-line"><Icon name="calendar" />{formatRangeLabel(checkIn, checkOut)}</p>}
        <p className="stay-line"><Icon name="users" />{formatGuestsLabel(item.guests, 0).replace('adulto', 'pessoa')}</p>
        {countdown !== undefined && <p className="stay-countdown"><Icon name="clock" /><strong>{countdown}</strong></p>}
        <p className="stay-code"><Icon name="receipt" />{item.code}</p>
        {UPCOMING.includes(item.status) && (
          <div className="stay-actions">
            <button type="button" className="stay-action" onClick={() => downloadStayIcs({ ...item, now: new Date(), siteName: name, locationLabel: cityLabel })}><Icon name="calendar" /><span>Adicionar à agenda</span></button>
            {item.status === 'confirmed' && location !== undefined && (
              <a className="stay-action" href={location.routeUrl} target="_blank" rel="noopener noreferrer"><Icon name="compass" /><span>Como chegar</span></a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

// "Reservas" tab of docs/preview/assets/account-bookings.js, over the guest's pre-reservations. Read only: changes go
// through the team on WhatsApp (no pay/cancel buttons in Pacote A). "Como chegar" only after the team confirmed.
export function AccountBookings(): ReactNode {
  const showcase = useShowcase();
  const [state, setState] = useState<ListState>({ status: 'loading' });
  useEffect(() => {
    let isActive = true;
    publicApi.fetchGuestReservations()
      .then((items) => { if (isActive) setState({ status: 'ready', items }); })
      .catch((error: unknown) => { if (isActive) setState({ status: 'error', message: describeError(error) }); });
    return () => { isActive = false; };
  }, []);

  if (state.status === 'loading') return <p className="showcase-state" role="status">Carregando suas reservas…</p>;
  if (state.status === 'error') return <p className="notice notice-error" role="alert">{state.message}</p>;
  const offers = showcase.status === 'ready' ? showcase.offers.all : [];
  const photoOf = (item: GuestReservation): string => offers.find((offer) => offer.title === item.packageName)?.photos[0]?.src ?? FALLBACK_PHOTO;
  const upcoming = state.items.filter((item) => UPCOMING.includes(item.status)).sort((first, second) => first.checkIn.localeCompare(second.checkIn));
  const history = state.items.filter((item) => !UPCOMING.includes(item.status)).sort((first, second) => second.checkIn.localeCompare(first.checkIn));
  if (state.items.length === 0) return <p className="empty-note"><Icon name="calendar" />Você ainda não tem pedidos de reserva.</p>;
  return (
    <div className="tab-panel">
      {upcoming.length > 0 && (
        <section className="stay-section">
          <h2><Icon name="key" />Próximas estadias</h2>
          <div className="stay-list">{upcoming.map((item, index) => <StayCard key={item.code} item={item} photo={photoOf(item)} isHero={index === 0} />)}</div>
        </section>
      )}
      {history.length > 0 && (
        <section className="stay-section">
          <h2><Icon name="history" />Histórico</h2>
          <div className="stay-list">{history.map((item) => <StayCard key={item.code} item={item} photo={photoOf(item)} isHero={false} />)}</div>
        </section>
      )}
    </div>
  );
}
