// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import type { GuestOrder } from '../../api/types';
import { showBrowserNotice } from '../../lib/browserNotice';
import type { LiveChange } from '../../lib/guestLiveChanges';
import { useGuestLiveData } from '../hooks/useGuestLiveData';
import { describeLiveChange, LiveNotices } from './LiveNotices';
import { StayOrders } from './StayOrders';

import { publicApi } from '../../api/publicApi';
import type { GuestReservation, RescheduleState, ReservationStatus } from '../../api/types';
import { t } from '../../i18n/messages';
import { describeBlockedReason } from '../../lib/rescheduleRules';
import { useCompanyTimeZone } from '../../context/useCompanyTimeZone';
import { formatHoldDeadline } from '../../lib/holdDeadline';
import { describeCountdown } from '../../lib/stayCountdown';
import { useShowcase } from '../ShowcaseContext';
import { formatGuestsLabel, formatRangeLabel, parseIso } from '../stayDates';
import { useSiteLocation } from '../hooks/useSiteLocation';
import { AddToCalendarMenu } from './AddToCalendarMenu';
import { GuestCompanionsDialog } from './GuestCompanionsDialog';
import { StayPayment } from './StayPayment';
import { StayPayNow } from './StayPayNow';
import { useIsPrepaidBooking } from '../../context/SiteContext';
import { todayIso } from '../../lib/format';
import { StaySecurityDeposit } from './StaySecurityDeposit';
import { StaySuggestions } from './StaySuggestions';
import { Icon } from './Icon';
import { PhotoImage } from './PhotoImage';
import { RescheduleDialog } from './RescheduleDialog';
import { ReservationJourney } from './ReservationJourney';
import { StayOrderDialog } from './StayOrderDialog';
import { TipTarget } from './TipTarget';
import { describePartyDraft, partyFromReservation } from '../../lib/party';

type ListState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly items: readonly GuestReservation[] };

const STATUS_STYLE: Readonly<Record<ReservationStatus, { readonly className: string; readonly icon: string }>> = {
  pending: { className: 'is-pending', icon: 'clock' },
  awaiting_payment: { className: 'is-pending', icon: 'clock' },
  payment_confirming: { className: 'is-confirming', icon: 'clock' },
  confirmed: { className: 'is-confirmed', icon: 'check-circle' },
  expired: { className: 'is-cancelled', icon: 'x-circle' },
  refused: { className: 'is-cancelled', icon: 'x-circle' },
  cancelled: { className: 'is-cancelled', icon: 'x-circle' },
};
const KIND_TITLE_KEY: Readonly<Record<GuestReservation['kind'], string>> = { lodging: 'showcase.stays.kind.lodging', event: 'showcase.stays.kind.event', restaurant: 'showcase.stays.kind.restaurant' };
const UPCOMING: readonly ReservationStatus[] = ['pending', 'awaiting_payment', 'payment_confirming', 'confirmed'];
// A prepaid hold still waiting for the deposit, or a confirmed stay whose balance may be open.
const PAYABLE_STATUSES: readonly ReservationStatus[] = ['awaiting_payment', 'confirmed'];
const RESCHEDULABLE_KINDS: readonly GuestReservation['kind'][] = ['lodging', 'restaurant'];
const COMPANION_KINDS: readonly GuestReservation['kind'][] = ['lodging', 'event', 'restaurant'];

type StayCardProps = {
  readonly item: GuestReservation; readonly photo: string | undefined; readonly isHero: boolean; readonly rescheduleState: RescheduleState | undefined;
  readonly orders: readonly GuestOrder[]; readonly changedCodes: ReadonlySet<string>; readonly isFocused?: boolean;
  readonly onOrder: (item: GuestReservation) => void; readonly onReschedule: (item: GuestReservation) => void; readonly onCompanions: (item: GuestReservation) => void; readonly onChanged: () => void;
};

function StayCard({ item, photo, isHero, isFocused = false, rescheduleState, orders, changedCodes, onOrder, onReschedule, onCompanions, onChanged }: StayCardProps): ReactNode {
  const location = useSiteLocation();
  const timeZone = useCompanyTimeZone();
  const isPrepaid = useIsPrepaidBooking();
  const style = STATUS_STYLE[item.status];
  const checkIn = parseIso(item.checkIn);
  const checkOut = item.checkOut === null ? undefined : parseIso(item.checkOut);
  const countdown = UPCOMING.includes(item.status) ? describeCountdown({ checkIn: item.checkIn, checkOut: item.checkOut, now: new Date() }) : undefined;
  const title = item.packageName ?? t(KIND_TITLE_KEY[item.kind]);
  const isTable = item.kind === 'restaurant';
  // A table never needs a big picture, and a stay without a photo would only show the placeholder: both get the slim card.
  const hasPhoto = !isTable && photo !== undefined && photo !== '';
  // A plain request (no hold, no charge yet) for a stay that has not started: the guest can ask for the payment themselves.
  const isPayable = isPrepaid && item.status === 'pending' && item.kind === 'lodging' && item.packageId !== null && item.checkIn > todayIso();
  return (
    <article id={`reserva-${item.code}`} className={`${isHero ? 'stay-card is-hero' : 'stay-card'}${hasPhoto ? '' : ' is-compact'}${isFocused ? ' is-focused' : ''}`}>
      {hasPhoto && <PhotoImage src={photo} alt="" loading="lazy" decoding="async" width="480" height="320" />}
      <div className="stay-body">
        <div className="stay-top"><h3>{title}</h3><TipTarget key={item.status} className={`status-chip ${style.className}${changedCodes.has(item.code) ? ' is-changed' : ''}`} tip={t(`showcase.stays.statusHint.${item.status}`)}><Icon name={style.icon} />{t(`showcase.stays.status.${item.status}`)}</TipTarget></div>
        {checkIn !== undefined && <p className="stay-line"><Icon name={isTable ? 'utensils' : 'calendar'} />{item.reservedTime === null ? formatRangeLabel(checkIn, checkOut) : t('showcase.stays.rangeAtTime', { range: formatRangeLabel(checkIn, checkOut), time: item.reservedTime })}</p>}
        <p className="stay-line"><Icon name="users" />{describePartyDraft(partyFromReservation(item), t)}</p>
        {countdown !== undefined && <p className="stay-countdown"><Icon name="clock" /><strong>{countdown}</strong></p>}
        {item.companyTradeName !== null && <p className="stay-line"><Icon name="briefcase" />{t('showcase.stays.onBehalf', { company: item.companyTradeName })}</p>}
        <p className="stay-code"><Icon name="receipt" />{item.code}</p>
        <ReservationJourney status={item.status} isPrepaid={item.paymentMethod !== null} paymentOutcome={item.paymentOutcome} paymentMethod={item.paymentMethod} deadline={formatHoldDeadline({ expiresAt: item.holdExpiresAt, timeZone })} />
        {UPCOMING.includes(item.status) && (
          <div className="stay-actions">
            <AddToCalendarMenu stay={item} />
            {COMPANION_KINDS.includes(item.kind) && item.guests > 1 && (
              <button type="button" className="stay-action" onClick={() => onCompanions(item)}><Icon name="users" /><span>{t('showcase.stays.companions')}</span></button>
            )}
            {item.kind === 'lodging' && (
              <button type="button" className="stay-action" onClick={() => onOrder(item)}><Icon name="utensils" /><span>{t('showcase.stays.orderDishes')}</span></button>
            )}
            {RESCHEDULABLE_KINDS.includes(item.kind) && rescheduleState !== undefined && (
              <button type="button" className="stay-action" disabled={!rescheduleState.isAllowed} aria-describedby={rescheduleState.isAllowed ? undefined : `reschedule-${item.code}`} onClick={() => onReschedule(item)}>
                <Icon name="calendar" /><span>{t('showcase.stays.reschedule')}</span>
              </button>
            )}
            {item.status === 'confirmed' && location !== undefined && (
              <a className="stay-action" href={location.routeUrl} target="_blank" rel="noopener noreferrer"><Icon name="compass" /><span>{t('showcase.stays.directions')}</span></a>
            )}
          </div>
        )}
        {RESCHEDULABLE_KINDS.includes(item.kind) && rescheduleState !== undefined && UPCOMING.includes(item.status) && !rescheduleState.isAllowed && (
          <p className="stay-hint" id={`reschedule-${item.code}`}><Icon name="clock" />{describeBlockedReason(rescheduleState)}</p>
        )}
        {(item.securityDepositCents ?? 0) > 0 && PAYABLE_STATUSES.includes(item.status) && <StaySecurityDeposit stay={item} onAccepted={onChanged} />}
        {item.paymentMethod !== null && PAYABLE_STATUSES.includes(item.status) && <StayPayment stay={item} />}
        {isPayable && <StayPayNow stay={item} onStarted={onChanged} />}
        <StayOrders orders={orders.filter((order) => order.reservationCode === item.code)} changedCodes={changedCodes} />
        {UPCOMING.includes(item.status) && <StaySuggestions stay={item} onChanged={onChanged} />}
      </div>
    </article>
  );
}


type Category = 'lodging' | 'restaurant' | 'event' | 'orders';
const CATEGORIES: readonly Category[] = ['lodging', 'restaurant', 'event', 'orders'];
const CATEGORY_ICON: Readonly<Record<Category, string>> = { lodging: 'key', restaurant: 'utensils', event: 'calendar', orders: 'receipt' };

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// Everything the guest may type to find a booking: code, package, kind, status, the dates (as shown, as ISO and as dd/mm/aaaa) and the company it was made for.
function searchText(item: GuestReservation): string {
  const checkIn = parseIso(item.checkIn);
  const checkOut = item.checkOut === null ? undefined : parseIso(item.checkOut);
  const brDate = (iso: string): string => iso.split('-').reverse().join('/');
  const dates = [item.checkIn, brDate(item.checkIn), item.checkOut ?? '', item.checkOut === null ? '' : brDate(item.checkOut), checkIn === undefined ? '' : formatRangeLabel(checkIn, checkOut)];
  return normalize([item.code, item.packageName ?? '', t(KIND_TITLE_KEY[item.kind]), t(`showcase.stays.status.${item.status}`), item.companyTradeName ?? '', ...dates].join(' '));
}

function orderSearchText(order: GuestOrder): string {
  return normalize([order.code, order.scheduledFor, order.scheduledFor.split('-').reverse().join('/'), t(`showcase.stays.orders.status.${order.status}`), ...order.items.map((entry) => entry.name)].join(' '));
}

// Waiting-for-payment first (it needs the guest), then by date.
function compareUpcoming(first: GuestReservation, second: GuestReservation): number {
  const firstRank = first.status === 'awaiting_payment' ? 0 : 1;
  const secondRank = second.status === 'awaiting_payment' ? 0 : 1;
  return firstRank - secondRank || first.checkIn.localeCompare(second.checkIn);
}

// "Reservas" tab of the prototype, over the guest's pre-reservations. The guest may move the dates alone within the company rule;
// any other change goes through the team on WhatsApp (no pay/cancel buttons in Pacote A). "Como chegar" only after the team confirmed.
export function AccountBookings(): ReactNode {
  const showcase = useShowcase();
  const [liveChanges, setLiveChanges] = useState<readonly LiveChange[]>([]);
  const live = useGuestLiveData((changes) => {
    setLiveChanges((current) => [...changes, ...current].slice(0, 5));
    for (const change of changes) showBrowserNotice({ title: change.code, body: describeLiveChange(change) });
  });
  const [ordering, setOrdering] = useState<GuestReservation | undefined>(undefined);
  const [rescheduling, setRescheduling] = useState<GuestReservation | undefined>(undefined);
  const [editingCompanions, setEditingCompanions] = useState<GuestReservation | undefined>(undefined);
  const [rescheduleStates, setRescheduleStates] = useState<Record<string, RescheduleState>>({});
  const [reloadCount, setReloadCount] = useState(0);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const { reload } = live;
  // "Acompanhar em Minha conta" links here with ?reserva=<code>: scroll to that booking once the list is drawn.
  const [searchParams] = useSearchParams();
  const focusCode = searchParams.get('reserva')?.trim().toUpperCase() || undefined;
  const isListReady = live.state.status === 'ready';
  useEffect(() => {
    if (focusCode === undefined || !isListReady) return;
    const target = document.getElementById(`reserva-${focusCode}`);
    if (target === null) return;
    target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  }, [focusCode, isListReady]);
  useEffect(() => {
    let isActive = true;
    publicApi.fetchRescheduleStates().then((states) => { if (isActive) setRescheduleStates(states); }).catch(() => undefined);
    if (reloadCount > 0) void reload();
    return () => { isActive = false; };
  }, [reloadCount, reload]);
  const state: ListState = live.state.status === 'ready' ? { status: 'ready', items: live.state.reservations } : live.state;
  const orders = live.state.status === 'ready' ? live.state.orders : [];
  const changedCodes = new Set(liveChanges.map((change) => change.code));

  if (state.status === 'loading') return <p className="showcase-state" role="status">{t('showcase.stays.loading')}</p>;
  if (state.status === 'error') return <p className="notice notice-error" role="alert">{state.message}</p>;
  const offers = showcase.status === 'ready' ? showcase.offers.all : [];
  const photoOf = (item: GuestReservation): string | undefined => offers.find((offer) => (item.packageId !== null && offer.id === item.packageId) || offer.title === item.packageName)?.photos[0]?.src;
  if (state.items.length === 0 && orders.length === 0) return <p className="empty-note"><Icon name="calendar" />{t('showcase.stays.empty')}</p>;
  const needle = normalize(query.trim());
  const matches = state.items.filter((item) => needle === '' || searchText(item).includes(needle));
  const reservationCodes = new Set(state.items.map((item) => item.code));
  // Orders that belong to a stay in the list show inside that stay; the others (table orders, dishes) get their own group.
  const looseOrders = orders.filter((order) => (order.reservationCode === null || !reservationCodes.has(order.reservationCode)) && (needle === '' || orderSearchText(order).includes(needle)));
  const byCategory = (kind: Category): readonly GuestReservation[] => (kind === 'orders' ? [] : matches.filter((item) => item.kind === kind));
  const counts: Readonly<Record<Category, number>> = { lodging: byCategory('lodging').length, restaurant: byCategory('restaurant').length, event: byCategory('event').length, orders: looseOrders.length };
  const visibleCategories = CATEGORIES.filter((kind) => counts[kind] > 0 && (category === 'all' || category === kind));
  const total = CATEGORIES.reduce((sum, kind) => sum + counts[kind], 0);
  const history = visibleCategories.flatMap((kind) => byCategory(kind).filter((item) => !UPCOMING.includes(item.status))).sort((first, second) => second.checkIn.localeCompare(first.checkIn));
  const hasQuery = needle !== '';
  const renderCard = (item: GuestReservation): ReactNode => (
    <StayCard key={item.code} isFocused={item.code === focusCode} item={item} photo={photoOf(item)} isHero={false} rescheduleState={rescheduleStates[item.code]} orders={orders} changedCodes={changedCodes} onOrder={setOrdering} onReschedule={setRescheduling} onCompanions={setEditingCompanions} onChanged={() => setReloadCount((count) => count + 1)} />
  );
  return (
    <div className="tab-panel">
      <LiveNotices changes={liveChanges} onDismiss={(change) => setLiveChanges((current) => current.filter((candidate) => candidate !== change))} />
      {ordering !== undefined && <StayOrderDialog stay={ordering} onClose={() => { setOrdering(undefined); setReloadCount((count) => count + 1); }} />}
      {editingCompanions !== undefined && <GuestCompanionsDialog stay={editingCompanions} onClose={() => setEditingCompanions(undefined)} onSaved={() => setReloadCount((count) => count + 1)} />}
      {rescheduling !== undefined && <RescheduleDialog stay={rescheduling} onClose={() => setRescheduling(undefined)} onChanged={() => setReloadCount((count) => count + 1)} />}
      <div className="stay-toolbar">
        <div className="stay-search" role="search">
          <Icon name="search" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('showcase.stays.searchPlaceholder')} aria-label={t('showcase.stays.search')} autoComplete="off" enterKeyHint="search" />
          {query !== '' && <button type="button" className="icon-button" aria-label={t('showcase.stays.searchClear')} onClick={() => setQuery('')}><Icon name="x" /></button>}
        </div>
        <Link className="btn btn-primary btn-small" to="/#hospedagem"><Icon name="calendar" />{t('showcase.stays.reserveAgain')}</Link>
      </div>
      <div className="stay-filters" role="group" aria-label={t('showcase.stays.filterLabel')}>
        <button type="button" className="stay-filter" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>{t('showcase.stays.category.all')}<span>{total}</span></button>
        {CATEGORIES.filter((kind) => counts[kind] > 0).map((kind) => (
          <button key={kind} type="button" className="stay-filter" aria-pressed={category === kind} onClick={() => setCategory(kind)}>{t(`showcase.stays.category.${kind}`)}<span>{counts[kind]}</span></button>
        ))}
      </div>
      {total === 0 && <p className="empty-note" role="status"><Icon name="search" />{hasQuery ? t('showcase.stays.noResults', { query: query.trim() }) : t('showcase.stays.empty')}</p>}
      {visibleCategories.map((kind) => {
        const upcoming = byCategory(kind).filter((item) => UPCOMING.includes(item.status)).sort(compareUpcoming);
        return (
          <section key={kind} className="stay-section" aria-labelledby={`stay-cat-${kind}`}>
            <h2 id={`stay-cat-${kind}`}><Icon name={CATEGORY_ICON[kind]} />{t(`showcase.stays.category.${kind}`)}<span className="stay-count">{counts[kind]}</span></h2>
            {kind === 'orders' ? <StayOrders title={t('showcase.stays.category.orders')} orders={looseOrders} changedCodes={changedCodes} /> : <div className="stay-list">{upcoming.map(renderCard)}</div>}
          </section>
        );
      })}
      {history.length > 0 && (
        <details className="stay-history" open={hasQuery || history.length <= 3 || history.some((item) => item.code === focusCode)}>
          <summary><Icon name="history" />{t('showcase.stays.historyCount', { count: history.length })}</summary>
          <div className="stay-list">{history.map(renderCard)}</div>
        </details>
      )}
    </div>
  );
}
