// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Link, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { CATEGORY_IDS, countByCategory, groupByCategory, looseOrdersOf, type CategoryId } from '../../lib/stayCategory';
import { countByFilter, isoDateAliases, matchesFilter, matchesQuery, STAY_FILTER_IDS, type StayFilterId } from '../../lib/stayFilter';

import type { GuestOrder } from '../../api/types';

import { showBrowserNotice } from '../../lib/browserNotice';
import type { LiveChange } from '../../lib/guestLiveChanges';
import { useGuestLiveData } from '../hooks/useGuestLiveData';
import { describeLiveChange, LiveNotices } from './LiveNotices';
import { StayOrders } from './StayOrders';
import { SkeletonCards } from './SkeletonCards';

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
import { StayInvoices } from './StayInvoices';
import { StayCancel } from './StayCancel';
import { StayCancelPaid } from './StayCancelPaid';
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
const PAGE_SIZE = 6;
const CATEGORY_ICON: Readonly<Record<CategoryId, string>> = { lodging: 'key', restaurant: 'utensils', event: 'party', orders: 'receipt' };
// A prepaid hold still waiting for the deposit, or a confirmed stay whose balance may be open.
const PAYABLE_STATUSES: readonly ReservationStatus[] = ['awaiting_payment', 'confirmed'];
const RESCHEDULABLE_KINDS: readonly GuestReservation['kind'][] = ['lodging', 'restaurant'];
const COMPANION_KINDS: readonly GuestReservation['kind'][] = ['lodging', 'event', 'restaurant'];

type StayCardProps = {
  readonly item: GuestReservation; readonly photo: string | undefined; readonly isHero: boolean; readonly rescheduleState: RescheduleState | undefined;
  readonly orders: readonly GuestOrder[]; readonly changedCodes: ReadonlySet<string>; readonly isFocused?: boolean; readonly enterIndex?: number | undefined;
  readonly onOrder: (item: GuestReservation) => void; readonly onReschedule: (item: GuestReservation) => void; readonly onCompanions: (item: GuestReservation) => void; readonly onChanged: () => void;
};

function StayCard({ item, photo, isHero, isFocused = false, enterIndex, rescheduleState, orders, changedCodes, onOrder, onReschedule, onCompanions, onChanged }: StayCardProps): ReactNode {
  const location = useSiteLocation();
  const timeZone = useCompanyTimeZone();
  const isPrepaid = useIsPrepaidBooking();
  const style = STATUS_STYLE[item.status];
  const checkIn = parseIso(item.checkIn);
  const checkOut = item.checkOut === null ? undefined : parseIso(item.checkOut);
  const countdown = UPCOMING.includes(item.status) ? describeCountdown({ checkIn: item.checkIn, checkOut: item.checkOut, now: new Date() }) : undefined;
  const title = item.packageName ?? t(KIND_TITLE_KEY[item.kind]);
  const isTable = item.kind === 'restaurant';
  // A table never needs a big picture, and a stay with no photo would only show the placeholder: both get the slim card.
  const hasPhoto = !isTable && photo !== undefined && photo !== '';
  // A plain request (no hold, no charge yet) for a stay that has not started: the guest can ask for the payment themselves.
  const isPayable = isPrepaid && item.status === 'pending' && item.kind === 'lodging' && item.packageId !== null && item.checkIn > todayIso();
  return (
    <article id={`reserva-${item.code}`} className={`${isHero ? 'stay-card is-hero' : 'stay-card'}${hasPhoto ? '' : ' is-compact'}${isFocused ? ' is-focused' : ''}${enterIndex === undefined ? '' : ' is-entering'}`} style={enterIndex === undefined ? undefined : { ['--enter-index' as string]: enterIndex }}>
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
        {item.paymentMethod !== null && PAYABLE_STATUSES.includes(item.status) && <StayPayment stay={item} onPaid={onChanged} />}
        {isPayable && <StayPayNow stay={item} onStarted={onChanged} />}
        {(item.status === 'awaiting_payment' || item.status === 'pending') && item.paymentOutcome !== 'received' && item.paymentOutcome !== 'issue' && <StayCancel stay={item} onCancelled={onChanged} />}
        {item.status === 'confirmed' && item.paymentOutcome === 'received' && (item.kind === 'lodging' || item.kind === 'event') && <StayCancelPaid stay={item} onChanged={onChanged} />}
        {item.status === 'confirmed' && (item.kind === 'lodging' || item.kind === 'event') && <StayInvoices stay={item} />}
        <StayOrders orders={orders.filter((order) => order.reservationCode === item.code)} changedCodes={changedCodes} onChanged={onChanged} />
        {UPCOMING.includes(item.status) && <StaySuggestions stay={item} onChanged={onChanged} />}
      </div>
    </article>
  );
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
  const [filter, setFilter] = useState<StayFilterId>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const { reload } = live;
  // Cards revealed by "show more" (or by reaching the end of the list) fade in; the first page never animates.
  const [enteringCodes, setEnteringCodes] = useState<ReadonlyMap<string, number>>(new Map());
  const loadMoreRef = useRef<() => void>(() => undefined);
  const [isRevealing, setIsRevealing] = useState(false);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(revealTimerRef.current), []);
  const hasScrolledRef = useRef(false);
  useEffect(() => {
    const markScrolled = (): void => { hasScrolledRef.current = true; };
    window.addEventListener('scroll', markScrolled, { passive: true, once: true });
    return () => window.removeEventListener('scroll', markScrolled);
  }, []);
  // The sentinel loads the next page by itself once the guest scrolls to the end; the button stays as the accessible alternative.
  const observerRef = useRef<IntersectionObserver | undefined>(undefined);
  const sentinelRef = useCallback((node: HTMLElement | null): void => {
    observerRef.current?.disconnect();
    observerRef.current = undefined;
    if (node === null || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && hasScrolledRef.current) loadMoreRef.current();
    }, { rootMargin: '0px 0px 160px 0px' });
    observer.observe(node);
    observerRef.current = observer;
  }, []);
  // "Acompanhar em Minha conta" links here with ?reserva=<code>: scroll to that booking once the list is drawn.
  const [searchParams] = useSearchParams();
  const focusCode = searchParams.get('reserva')?.trim().toUpperCase() || undefined;
  const orderDay = searchParams.get('pedidoData');
  const orderTime = searchParams.get('pedidoHora');
  const orderLinkKey = focusCode && orderDay && orderTime && /^\d{4}-\d{2}-\d{2}$/.test(orderDay) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(orderTime)
    ? `${focusCode}:${orderDay}:${orderTime}` : undefined;
  const openedOrderLink = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!orderLinkKey || openedOrderLink.current === orderLinkKey || live.state.status !== 'ready') return;
    const item = live.state.reservations.find((stay) => stay.code === focusCode && stay.kind === 'lodging' && stay.status === 'confirmed');
    if (!item || !orderDay || orderDay < item.checkIn || orderDay > (item.checkOut ?? item.checkIn)) return;
    openedOrderLink.current = orderLinkKey;
    setOrdering(item);
  }, [orderLinkKey, focusCode, orderDay, live.state]);
  const isListReady = live.state.status === 'ready';
  const hasFocusedStay = live.state.status === 'ready' && focusCode !== undefined && live.state.reservations.some((item) => item.code === focusCode);
  // A booking made a moment ago may not be in the list the page loaded earlier: ask for the list again once (the 30 s refresh would take its time).
  const reloadedForRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (focusCode === undefined || !isListReady || hasFocusedStay || reloadedForRef.current === focusCode) return;
    reloadedForRef.current = focusCode;
    void reload();
  }, [focusCode, isListReady, hasFocusedStay, reload]);
  useEffect(() => {
    if (focusCode === undefined || !isListReady || !hasFocusedStay) return;
    const target = document.getElementById(`reserva-${focusCode}`);
    if (target === null) return;
    target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  }, [focusCode, isListReady, hasFocusedStay]);
  useEffect(() => {
    let isActive = true;
    publicApi.fetchRescheduleStates().then((states) => { if (isActive) setRescheduleStates(states); }).catch(() => undefined);
    if (reloadCount > 0) void reload();
    return () => { isActive = false; };
  }, [reloadCount, reload]);
  const state: ListState = live.state.status === 'ready' ? { status: 'ready', items: live.state.reservations } : live.state;
  const orders = live.state.status === 'ready' ? live.state.orders : [];
  const changedCodes = new Set(liveChanges.map((change) => change.code));

  if (state.status === 'loading') return <SkeletonCards count={3} label={t('showcase.stays.loading')} />;
  if (state.status === 'error') return <p className="notice notice-error" role="alert">{state.message}</p>;
  const offers = showcase.status === 'ready' ? showcase.offers.all : [];
  const photoOf = (item: GuestReservation): string | undefined => offers.find((offer) => (item.packageId !== null && offer.id === item.packageId) || offer.title === item.packageName)?.photos[0]?.src;
  if (state.items.length === 0) return <p className="empty-note"><Icon name="calendar" />{t('showcase.stays.empty')}</p>;
  const counts = countByFilter(state.items);
  const searchTextOf = (item: GuestReservation): string => [
    item.code, item.packageName ?? '', t(KIND_TITLE_KEY[item.kind]), t(`showcase.stays.status.${item.status}`), isoDateAliases(item.checkIn), isoDateAliases(item.checkOut),
    ...orders.filter((order) => order.reservationCode === item.code).flatMap((order) => [order.code, ...order.items.map((entry) => entry.name)]),
  ].join(' ');
  const isFiltering = query.trim() !== '' || filter !== 'all' || category !== 'all';
  const byFilter = state.items.filter((item) => matchesFilter(item.status, filter) && matchesQuery(searchTextOf(item), query));
  // Orders that belong to a stay on the list show inside its card; the others (dishes ordered alone) get their own group.
  const looseOrders = filter === 'all' || filter === 'upcoming'
    ? looseOrdersOf(orders, state.items).filter((order) => matchesQuery([order.code, isoDateAliases(order.scheduledFor), ...order.items.map((entry) => entry.name)].join(' '), query))
    : [];
  const categoryCounts = countByCategory(byFilter, looseOrders.length);
  const shown = byFilter.filter((item) => category === 'all' || item.kind === category);
  const showLooseOrders = looseOrders.length > 0 && (category === 'all' || category === 'orders');
  const upcoming = shown.filter((item) => UPCOMING.includes(item.status)).sort((first, second) => first.checkIn.localeCompare(second.checkIn));
  const history = shown.filter((item) => !UPCOMING.includes(item.status)).sort((first, second) => second.checkIn.localeCompare(first.checkIn));
  // Arriving from "Ver na minha conta" (?reserva=CODE), the booking has to be on screen: the list shows everything instead of stopping at the first page, and the scroll below finds its card.
  const limit = focusCode !== undefined && state.items.some((item) => item.code === focusCode) ? Math.max(visibleCount, state.items.length) : visibleCount;
  const visibleUpcoming = upcoming.slice(0, limit);
  const visibleHistory = history.slice(0, Math.max(0, limit - visibleUpcoming.length));
  const hiddenCount = shown.length - visibleUpcoming.length - visibleHistory.length;
  const loadMore = (): void => {
    if (isRevealing) return;
    const before = new Set([...visibleUpcoming, ...visibleHistory].map((item) => item.code));
    const nextCount = visibleCount + PAGE_SIZE;
    const nextUpcoming = upcoming.slice(0, nextCount);
    const nextHistory = history.slice(0, Math.max(0, nextCount - nextUpcoming.length));
    const added = [...nextUpcoming, ...nextHistory].filter((item) => !before.has(item.code));
    const reveal = (): void => {
      setEnteringCodes(new Map(added.map((item, index) => [item.code, index])));
      setVisibleCount(nextCount);
      setIsRevealing(false);
    };
    // A short placeholder first (skipped with reduced motion), so the new page does not pop in out of nowhere.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { reveal(); return; }
    setIsRevealing(true);
    revealTimerRef.current = setTimeout(reveal, 260);
  };
  loadMoreRef.current = loadMore;
  const refresh = (): void => setReloadCount((count) => count + 1);
  const FILTER_LABEL_KEY: Readonly<Record<StayFilterId, string>> = { all: 'showcase.stays.filter.all', upcoming: 'showcase.stays.filter.upcoming', awaiting: 'showcase.stays.filter.awaiting', history: 'showcase.stays.filter.history' };
  const renderCard = (item: GuestReservation, isHero: boolean): ReactNode => (
    <StayCard key={item.code} enterIndex={enteringCodes.get(item.code)} isFocused={item.code === focusCode} item={item} photo={photoOf(item)} isHero={isHero} rescheduleState={rescheduleStates[item.code]} orders={orders} changedCodes={changedCodes} onOrder={setOrdering} onReschedule={setRescheduling} onCompanions={setEditingCompanions} onChanged={refresh} />
  );
  const renderGroups = (items: readonly GuestReservation[], hasHero: boolean): ReactNode => {
    const groups = groupByCategory(items);
    return groups.map((group, groupIndex) => (
      <div key={group.id} className="stay-group">
        {groups.length > 1 && <h3 className="stay-group-title"><Icon name={CATEGORY_ICON[group.id]} />{t(`showcase.stays.category.${group.id}`)}<span className="stay-filter-count">{group.items.length}</span></h3>}
        <div className="stay-list">{group.items.map((item, index) => renderCard(item, hasHero && groupIndex === 0 && index === 0 && groups.length === 1))}</div>
      </div>
    ));
  };
  return (
    <div className="tab-panel">
      {ordering !== undefined && <StayOrderDialog stay={ordering} initialSlot={orderLinkKey && ordering.code === focusCode && orderDay && orderTime
        ? { day: orderDay, time: orderTime } : undefined} onClose={() => { setOrdering(undefined); setReloadCount((count) => count + 1); }} />}
      {editingCompanions !== undefined && <GuestCompanionsDialog stay={editingCompanions} onClose={() => setEditingCompanions(undefined)} onSaved={() => setReloadCount((count) => count + 1)} />}
      {rescheduling !== undefined && <RescheduleDialog stay={rescheduling} onClose={() => setRescheduling(undefined)} onChanged={() => setReloadCount((count) => count + 1)} />}
      <div className="stay-toolbar">
        <div className="stay-search">
          <Icon name="search" />
          <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setVisibleCount(PAGE_SIZE); }} placeholder={t('showcase.stays.filter.placeholder')} aria-label={t('showcase.stays.filter.searchLabel')} autoComplete="off" enterKeyHint="search" />
          {query !== '' && <button type="button" className="icon-button" aria-label={t('showcase.stays.filter.clear')} onClick={() => { setQuery(''); setVisibleCount(PAGE_SIZE); }}><Icon name="x" /></button>}
        </div>
        <Link className="btn btn-primary btn-small stay-reserve-again" to="/#hospedagem"><Icon name="calendar" />{t('showcase.stays.reserveAgain')}</Link>
      </div>
      <div className="stay-filters" role="group" aria-label={t('showcase.stays.filter.groupLabel')}>
        {STAY_FILTER_IDS.filter((id) => id === 'all' || counts[id] > 0 || filter === id).map((id) => (
          <button key={id} type="button" className="stay-filter" aria-pressed={filter === id} onClick={() => { setFilter(id); setVisibleCount(PAGE_SIZE); }}>
            {t(FILTER_LABEL_KEY[id])}<span className="stay-filter-count">{counts[id]}</span>
          </button>
        ))}
      </div>
      {CATEGORY_IDS.filter((id) => categoryCounts[id] > 0).length > 1 && (
        <div className="stay-filters stay-categories" role="group" aria-label={t('showcase.stays.category.groupLabel')}>
          <button type="button" className="stay-filter" aria-pressed={category === 'all'} onClick={() => { setCategory('all'); setVisibleCount(PAGE_SIZE); }}>{t('showcase.stays.category.all')}</button>
          {CATEGORY_IDS.filter((id) => categoryCounts[id] > 0).map((id) => (
            <button key={id} type="button" className="stay-filter" aria-pressed={category === id} onClick={() => { setCategory(id); setVisibleCount(PAGE_SIZE); }}>
              <Icon name={CATEGORY_ICON[id]} />{t(`showcase.stays.category.${id}`)}<span className="stay-filter-count">{categoryCounts[id]}</span>
            </button>
          ))}
        </div>
      )}
      <LiveNotices changes={liveChanges} onDismiss={(change) => setLiveChanges((current) => current.filter((candidate) => candidate !== change))} />
      {shown.length === 0 && !showLooseOrders && <p className="empty-note" role="status"><Icon name="search" />{t('showcase.stays.filter.noResults')}</p>}
      {isFiltering && shown.length > 0 && <p className="stay-result-count" role="status">{t('showcase.stays.filter.results', { count: shown.length })}</p>}
      {visibleUpcoming.length > 0 && (
        <section className="stay-section">
          <h2><Icon name="key" />{t('showcase.stays.upcoming')}</h2>
          {renderGroups(visibleUpcoming, !isFiltering)}
        </section>
      )}
      {visibleHistory.length > 0 && (
        <section className="stay-section">
          <h2><Icon name="history" />{t('showcase.stays.history')}</h2>
          {renderGroups(visibleHistory, false)}
        </section>
      )}
      {showLooseOrders && (
        <section className="stay-section" aria-labelledby="stay-cat-orders">
          <h2 id="stay-cat-orders"><Icon name="receipt" />{t('showcase.stays.category.orders')}</h2>
          <StayOrders title={t('showcase.stays.category.orders')} orders={looseOrders} changedCodes={changedCodes} onChanged={refresh} />
        </section>
      )}
      {isRevealing && <SkeletonCards count={Math.min(PAGE_SIZE, hiddenCount, 3)} label={t('showcase.stays.loading')} />}
      {hiddenCount > 0 && !isRevealing && <p key={visibleCount} ref={sentinelRef} className="stay-more"><button type="button" className="btn btn-ghost" onClick={loadMore}>{t('showcase.stays.filter.showMore', { count: hiddenCount })}</button></p>}
    </div>
  );
}
