// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type TouchEvent } from 'react';

import { formatDateValue } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { crossesBlockedDays, lastSelectableEnd, NO_BLOCKED_DAYS, type BlockedDays } from '../bookedNights';
import { chooseQuickPicks, listQuickPicks, type QuickPick } from '../dateRangeQuickPicks';
import type { DateRange } from '../hooks/dateRange.types';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { usePopover } from '../hooks/usePopover';
import { useScrollLock } from '../hooks/useScrollLock';
import { addDays, diffInDays, formatDayMonth, formatFullDate, formatRangeLabel, toIso, today } from '../stayDates';
import { packageDaysIn, type StartRule } from '../packageCalendar';
import { applyTypedDate, isTypedDateComplete, maskTypedDate, nearestValidDate, parseTypedDate } from '../typedDates';
import { useOwnStayDays } from '../hooks/useOwnStayDays';
import { DateRangeMonth } from './DateRangeMonth';
import { Icon } from './Icon';

const WIDE_QUERY = '(min-width: 860px)';
// A single date closes on its own once picked; a range stays open so the guest sees entrada, saída and the nights, and closes with "Pronto".
const CLOSE_DELAY_MS = 700;
const SWIPE_MIN_PX = 48;
function typedTextOf(date: Date | undefined): string {
  return date === undefined ? '' : `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}
const KEY_STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

type DateRangePickerProps = {
  readonly id: string;
  readonly label: string;
  readonly range: DateRange;
  readonly onChange: (range: DateRange) => void;
  readonly isCheckOutOptional?: boolean;
  // Days held by confirmed reservations of the chosen unit: struck through, and a range cannot cross them.
  readonly blockedDays?: BlockedDays;
  // The occupied days of the chosen unit are still being read: the month says so (no jump) instead of looking free.
  readonly isLoadingDays?: boolean;
  // Opens the calendar when this number changes (the prototype's `openDates` after picking a unit).
  readonly openSignal?: number;
  // Inside a dialog: one month, so the calendar fits the dialog width instead of being clipped.
  readonly isCompact?: boolean;
  // One day instead of a range (a table booking): no end tab, no range shortcuts, a pick commits at once.
  readonly isSingleDate?: boolean;
  // Days that cannot be chosen at all (e.g. weekdays the restaurant is closed).
  readonly isDayClosed?: (date: Date) => boolean;
  // Where the calendar opens while nothing is chosen (default: today).
  readonly startMonth?: Date | undefined;
  // Package rules (spec 006): only the allowed start days can be picked, and a fixed length closes the range on the first tap.
  readonly startRule?: StartRule | undefined;
};

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function summaryOf(checkIn: Date | undefined, checkOut: Date | undefined): string {
  if (checkIn !== undefined && checkOut !== undefined) return t('booking.dates.nights', { count: diffInDays(checkIn, checkOut) });
  return checkIn === undefined ? t('booking.dates.tapCheckIn') : t('booking.dates.nowCheckOut');
}

// The prototype's date range picker (docs/preview date-range-picker.js + date-range-markup.js): trigger, Entrada/Saída
// tabs, quick picks, months with national holidays, hover preview and a bottom sheet on narrow screens.
export function DateRangePicker({ id, label, range, onChange, isCheckOutOptional = false, blockedDays = NO_BLOCKED_DAYS, isLoadingDays = false, openSignal = 0, isCompact = false, isSingleDate = false, isDayClosed, startMonth, startRule }: DateRangePickerProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{ x: number; y: number } | undefined>(undefined);
  const popover = usePopover(rootRef, undefined, { animateExit: true });
  const openPopover = popover.open;
  const isWide = useMediaQuery(WIDE_QUERY);
  const { checkIn, checkOut } = range;
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(checkIn ?? today()));
  const [focusDate, setFocusDate] = useState(() => checkIn ?? today());
  const [hover, setHover] = useState<Date | undefined>(undefined);
  const [edge, setEdge] = useState<'in' | 'out'>('in');
  const isFixedLength = startRule?.isAlwaysFixed === true;
  const picks = useMemo<readonly QuickPick[]>(() => (popover.isOpen && !isFixedLength ? listQuickPicks() : []), [popover.isOpen, isFixedLength]);
  const monthCount = isWide && !isCompact ? 2 : 1;
  const isComplete = checkIn !== undefined && (checkOut !== undefined || isCheckOutOptional || isSingleDate);
  const value = isSingleDate && checkIn !== undefined ? formatFullDate(checkIn) : formatRangeLabel(checkIn, checkOut);
  useScrollLock(popover.isOpen && !isWide);
  const isInclusive = isCheckOutOptional;
  const lastEnd = useMemo(() => (checkIn !== undefined && checkOut === undefined ? lastSelectableEnd({ checkIn, blocked: blockedDays, isInclusive }) : undefined), [checkIn, checkOut, blockedDays, isInclusive]);

  useEffect(() => {
    if (openSignal > 0) openPopover();
  }, [openSignal, openPopover]);

  // Typing dates: the same rules as the calendar, with the reason when one is refused. The fields follow the calendar picks.
  const [typed, setTyped] = useState({ in: typedTextOf(checkIn), out: typedTextOf(checkOut) });
  // Why a day or a typed date was refused, with the closest valid one when there is one.
  const [refusal, setRefusal] = useState<{ readonly message: string; readonly suggestion?: { readonly date: Date; readonly edge: 'in' | 'out' } | undefined } | undefined>(undefined);
  useEffect(() => {
    setTyped({ in: typedTextOf(checkIn), out: typedTextOf(checkOut) });
    setRefusal(undefined);
  }, [checkIn, checkOut]);

  function isStartOk(date: Date): boolean {
    return isDayClosed?.(date) !== true && !isHeld(date) && (startRule === undefined || startRule.isAllowed(date));
  }

  function isEndOk(start: Date, date: Date): boolean {
    return date > start && isDayClosed?.(date) !== true && (startRule === undefined || startRule.isEndAllowed(start, date)) && !crossesBlockedDays({ checkIn: start, checkOut: date, blocked: blockedDays, isInclusive });
  }

  // The reason in plain words and the closest valid date, for the edge the guest was choosing.
  function explainRefusal(edgeKey: 'in' | 'out', date: Date, fallback?: string): void {
    const start = edgeKey === 'out' ? checkIn : undefined;
    const reason = edgeKey === 'out' && start !== undefined ? startRule?.refusalOf(start, date) : startRule?.refusalOf(date);
    const message = fallback ?? reason ?? t(edgeKey === 'out' ? 'booking.dates.refusedEnd' : 'booking.dates.refusedStart');
    const suggested = nearestValidDate({ from: date, today: today(), isOk: (candidate) => (edgeKey === 'out' && start !== undefined ? isEndOk(start, candidate) : isStartOk(candidate)) });
    setRefusal({ message, suggestion: suggested === undefined ? undefined : { date: suggested, edge: edgeKey } });
  }

  function handleRefusedDay(date: Date): void {
    const isChoosingStart = edge === 'in' || checkIn === undefined || checkOut !== undefined || startRule?.endFor(checkIn) !== undefined;
    explainRefusal(isChoosingStart ? 'in' : 'out', date, !isChoosingStart && lastEnd !== undefined && date > lastEnd ? t('booking.dates.typeHeld') : undefined);
  }

  function handleUseSuggestion(): void {
    if (refusal?.suggestion === undefined) return;
    const { date, edge: suggestedEdge } = refusal.suggestion;
    setRefusal(undefined);
    if (suggestedEdge === 'out' && checkIn !== undefined) {
      setEdge('out');
      commit({ checkIn, checkOut: date });
      setViewMonth(startOfMonth(date));
      return;
    }
    handlePick(date);
    setViewMonth(startOfMonth(date));
  }

  function handleTyped(edgeKey: 'in' | 'out', raw: string): void {
    const text = maskTypedDate(raw);
    setTyped((current) => ({ ...current, [edgeKey]: text }));
    if (!isTypedDateComplete(text)) {
      setRefusal(undefined);
      return;
    }
    const outcome = applyTypedDate({ edge: edgeKey, text, context: { range, today: today(), blocked: blockedDays, isInclusive: isCheckOutOptional, isSingleDate, isDayClosed, startRule } });
    if (outcome.error !== undefined) {
      const typedDate = parseTypedDate(text);
      if (typedDate !== undefined && typedDate >= today()) explainRefusal(edgeKey, typedDate, outcome.error);
      else setRefusal({ message: outcome.error });
      return;
    }
    setRefusal(undefined);
    const next = outcome.range;
    const shown = next.checkIn ?? today();
    setFocusDate(shown);
    setViewMonth(startOfMonth(edgeKey === 'out' ? next.checkOut ?? shown : shown));
    setEdge(edgeKey === 'in' && next.checkOut === undefined && !isSingleDate ? 'out' : 'in');
    onChange(next);
  }

  function isHeld(date: Date): boolean {
    return blockedDays.has(toIso(date));
  }

  // While choosing the end, days past the first held night are out of reach; a day before the start restarts the range.
  function isBlocked(date: Date): boolean {
    if (isDayClosed?.(date) === true) return true;
    const isChoosingStart = edge === 'in' || checkIn === undefined || checkOut !== undefined || startRule?.endFor(checkIn) !== undefined;
    if (startRule !== undefined && isChoosingStart && !startRule.isAllowed(date)) return true;
    // A free length still has the company calendar's minimum, departure days off and closed dates.
    if (startRule !== undefined && !isChoosingStart && checkIn !== undefined && date > checkIn && !startRule.isEndAllowed(checkIn, date)) return true;
    return edge === 'out' && checkIn !== undefined && checkOut === undefined && lastEnd !== undefined && date > lastEnd;
  }

  useEffect(() => {
    if (popover.isOpen) popoverRef.current?.querySelector<HTMLElement>(`[data-iso="${toIso(focusDate)}"]`)?.focus();
  }, [popover.isOpen, focusDate, viewMonth]);

  function handleToggle(): void {
    if (!popover.isOpen) {
      const opening = checkIn ?? (startMonth !== undefined && startMonth > today() ? startMonth : today());
      setFocusDate(opening);
      setViewMonth(startOfMonth(opening));
      setHover(undefined);
      setEdge('in');
    }
    popover.toggle();
  }

  function handleClose(): void {
    popover.close();
    triggerRef.current?.focus();
  }

  function commit(next: DateRange): void {
    setHover(undefined);
    setEdge('in');
    onChange(next);
    if (isSingleDate) window.setTimeout(handleClose, CLOSE_DELAY_MS);
  }

  function handlePick(date: Date): void {
    setFocusDate(date);
    if (isSingleDate) return commit({ checkIn: date, checkOut: undefined });
    const fixedEnd = startRule?.endFor(date);
    if (fixedEnd !== undefined) return commit({ checkIn: date, checkOut: fixedEnd });
    if (edge === 'out' && checkIn !== undefined && date > checkIn) return commit({ checkIn, checkOut: date });
    setEdge('out');
    onChange({ checkIn: date, checkOut: undefined });
  }

  function isPickBlocked(pick: QuickPick): boolean {
    if (!isStartOk(pick.checkIn)) return true;
    if (crossesBlockedDays({ checkIn: pick.checkIn, checkOut: pick.checkOut, blocked: blockedDays, isInclusive })) return true;
    if (startRule === undefined) return false;
    // A shortcut the package or the company calendar would refuse (wrong arrival day, other end, minimum) is not offered.
    const fixedEnd = startRule.endFor(pick.checkIn);
    return !startRule.isAllowed(pick.checkIn) || (fixedEnd !== undefined && diffInDays(fixedEnd, pick.checkOut) !== 0) || !startRule.isEndAllowed(pick.checkIn, pick.checkOut);
  }

  function handleQuickPick(pick: QuickPick): void {
    setFocusDate(pick.checkIn);
    setViewMonth(startOfMonth(pick.checkIn));
    commit({ checkIn: pick.checkIn, checkOut: pick.checkOut });
  }

  function handleNavigate(delta: number): void {
    setViewMonth((current) => addMonths(current, delta));
  }

  // Phone: a horizontal swipe over the month turns the page, like the arrows.
  function handleSwipeStart(event: TouchEvent<HTMLDivElement>): void {
    const touch = event.touches[0];
    swipeRef.current = touch === undefined ? undefined : { x: touch.clientX, y: touch.clientY };
  }

  function handleSwipeEnd(event: TouchEvent<HTMLDivElement>): void {
    const start = swipeRef.current;
    const touch = event.changedTouches[0];
    swipeRef.current = undefined;
    if (start === undefined || touch === undefined) return;
    const deltaX = touch.clientX - start.x;
    if (Math.abs(deltaX) < SWIPE_MIN_PX || Math.abs(deltaX) < Math.abs(touch.clientY - start.y) * 1.5) return;
    if (deltaX < 0) handleNavigate(1);
    else if (viewMonth > startOfMonth(today())) handleNavigate(-1);
  }

  function handleClear(): void {
    setHover(undefined);
    setEdge('in');
    onChange({ checkIn: undefined, checkOut: undefined });
  }

  function handleHover(date: Date): void {
    if (edge === 'out' && checkIn !== undefined) setHover(date);
  }

  function handleDayKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const step = KEY_STEPS[event.key];
    if (step === undefined || !(event.target as HTMLElement).classList.contains('day')) return;
    event.preventDefault();
    const next = addDays(focusDate, step);
    const target = next < today() ? today() : next;
    setFocusDate(target);
    if (target < viewMonth || target >= addMonths(viewMonth, monthCount)) setViewMonth(startOfMonth(target));
  }

  function handleRootKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'Escape' || !popover.isOpen) return;
    event.stopPropagation();
    handleClose();
  }

  const fixedEndNote = checkIn === undefined || startRule === undefined ? undefined : startRule.fixedEndNote(checkIn);
  const selection = { checkIn, checkOut, hover, focusDate };
  const isChoosingStartNow = edge === 'in' || checkIn === undefined || checkOut !== undefined || startRule?.endFor(checkIn) !== undefined;
  const shouldShowPackageDays = popover.isOpen && startRule !== undefined && isChoosingStartNow && !isSingleDate;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- isStartOk reads only startRule, blockedDays and isDayClosed
  const packageDays = useMemo(() => (shouldShowPackageDays && startRule !== undefined
    ? packageDaysIn({ startRule, from: viewMonth, to: addDays(addMonths(viewMonth, monthCount), -1), isStartOk: (date) => date >= today() && isStartOk(date) })
    : undefined), [shouldShowPackageDays, startRule, viewMonth, monthCount, blockedDays, isDayClosed]);
  const ownStayDays = useOwnStayDays(isSingleDate !== true);
  const isOwnStay = ownStayDays.size === 0 ? undefined : (date: Date): boolean => ownStayDays.has(toIso(date));
  const isPackageDay = packageDays === undefined ? undefined : (date: Date): boolean => packageDays.has(toIso(date));
  const notices = popover.isOpen && startRule !== undefined ? startRule.noticesFor(viewMonth, addDays(addMonths(viewMonth, monthCount), -1)) : [];
  return (
    <div className="field" id={`${id}Field`} ref={rootRef} onKeyDown={handleRootKeyDown}>
      <span className="field-label" id={`${id}Label`}><Icon name="calendar" />{label}</span>
      <button type="button" className="field-trigger" id={id} ref={triggerRef} data-trigger aria-haspopup="dialog" aria-expanded={popover.isOpen} title={value === '' ? undefined : value}
        aria-labelledby={`${id}Label ${id}Value`} onClick={handleToggle}>
        <Icon name="calendar" />
        <span className={value === '' ? 'field-value is-placeholder' : 'field-value'} id={`${id}Value`}>{value === '' ? isSingleDate ? t('booking.dates.chooseDate') : t('booking.dates.chooseDates') : value}</span>
        <Icon name="chevron-down" className="icon-chevron" />
      </button>
      {popover.isOpen && <div className={popover.isClosing ? 'popover-scrim is-closing' : 'popover-scrim'} onClick={handleClose} />}
      {popover.isOpen && (
        <div className={popover.isClosing ? 'popover date-popover is-closing' : 'popover date-popover'} role="dialog" aria-label={isSingleDate ? t('booking.dates.dialogSingle') : t('booking.dates.dialogRange')} aria-modal={!isWide} ref={popoverRef} onKeyDown={handleDayKeyDown}>
          <div className="popover-head">
            <div className={isSingleDate ? 'range-tabs is-single' : 'range-tabs'}>
              <button type="button" className={edge === 'in' ? 'range-tab is-active' : 'range-tab'} onClick={() => setEdge('in')}>
                <small>{isCheckOutOptional || isSingleDate ? t('booking.dates.tabDate') : t('booking.dates.tabCheckIn')}</small><strong>{checkIn === undefined ? t('booking.dates.choose') : formatDayMonth(checkIn)}</strong>
              </button>
              {!isSingleDate && <Icon name="arrow-right" />}
              {!isSingleDate && (
                <button type="button" className={edge === 'out' ? 'range-tab is-active' : 'range-tab'} disabled={checkIn === undefined} onClick={() => setEdge('out')}>
                  <small>{isCheckOutOptional ? t('booking.dates.tabUntil') : t('booking.dates.tabCheckOut')}</small><strong>{checkOut === undefined ? t('booking.dates.choose') : formatDayMonth(checkOut)}</strong>
                </button>
              )}
            </div>
            <div className="month-nav">
              <button type="button" className="icon-button" aria-label={t('booking.dates.previousMonth')} disabled={viewMonth <= startOfMonth(today())} onClick={() => handleNavigate(-1)}><Icon name="chevron-left" /></button>
              <button type="button" className="icon-button" aria-label={t('booking.dates.nextMonth')} onClick={() => handleNavigate(1)}><Icon name="chevron-right" /></button>
            </div>
          </div>
          <div className="typed-dates">
            <label className="typed-date">
              <span>{!isSingleDate && !isCheckOutOptional && <Icon name="log-in" />}{isSingleDate ? t('booking.dates.typeDate') : isCheckOutOptional ? t('booking.dates.typeDate') : t('booking.dates.typeIn')}</span>
              <input type="text" inputMode="numeric" autoComplete="off" placeholder={t('booking.dates.typeHint')} maxLength={10} value={typed.in} aria-invalid={refusal !== undefined && typed.in.length === 10 && edge === 'in'}
                onChange={(event) => handleTyped('in', event.target.value)} />
            </label>
            {!isSingleDate && (
              <label className="typed-date">
                <span>{!isCheckOutOptional && <Icon name="log-out" />}{isCheckOutOptional ? t('booking.dates.typeUntil') : t('booking.dates.typeOut')}</span>
                <input type="text" inputMode="numeric" autoComplete="off" placeholder={t('booking.dates.typeHint')} maxLength={10} value={typed.out} disabled={checkIn === undefined}
                  onChange={(event) => handleTyped('out', event.target.value)} />
              </label>
            )}
          </div>
          {refusal !== undefined && (
            <p className="date-refusal" role="alert">
              <span>{refusal.message}</span>
              {refusal.suggestion !== undefined && (
                <button type="button" className="btn btn-ghost btn-small" onClick={handleUseSuggestion}>{t('booking.dates.useDate', { date: formatFullDate(refusal.suggestion.date) })}</button>
              )}
            </p>
          )}
          {startRule !== undefined && startRule.summary !== '' && <p className="date-note" role="note"><Icon name="calendar" />{startRule.summary}</p>}
          {fixedEndNote !== undefined && <p className="date-note is-end-note" role="status"><Icon name="calendar" />{fixedEndNote}</p>}
          {!isSingleDate && <div className="quick-picks" role="group" aria-label={t('booking.dates.suggestions')}>
            {chooseQuickPicks(picks, (pick) => !isPickBlocked(pick)).map((pick) => {
              const isSelected = checkIn !== undefined && checkOut !== undefined && diffInDays(pick.checkIn, checkIn) === 0 && diffInDays(pick.checkOut, checkOut) === 0;
              return (
                <button key={toIso(pick.checkIn)} type="button" className="quick-pick" aria-pressed={isSelected} onClick={() => handleQuickPick(pick)}>
                  <Icon name={pick.icon} />
                  <span><strong>{pick.label}</strong><small>{formatRangeLabel(pick.checkIn, pick.checkOut)}</small></span>
                </button>
              );
            })}
          </div>}
          <div className="month-bar">
            <button type="button" className="icon-button" aria-label={t('booking.dates.previousMonth')} disabled={viewMonth <= startOfMonth(today())} onClick={() => handleNavigate(-1)}><Icon name="chevron-left" /></button>
            <strong aria-live="polite">{formatDateValue(viewMonth, { month: 'long', year: 'numeric' })}</strong>
            <button type="button" className="icon-button" aria-label={t('booking.dates.nextMonth')} onClick={() => handleNavigate(1)}><Icon name="chevron-right" /></button>
          </div>
          <div className={isLoadingDays ? 'months is-loading' : 'months'} aria-busy={isLoadingDays} data-loading-label={isLoadingDays ? t('booking.dates.checking') : undefined} onMouseLeave={() => setHover(undefined)} onTouchStart={handleSwipeStart} onTouchEnd={handleSwipeEnd}>
            {Array.from({ length: monthCount }, (_, index) => addMonths(viewMonth, index)).map((monthStart) => (
              <DateRangeMonth key={monthStart.getTime()} monthStart={monthStart} selection={selection} onPick={handlePick} onRefused={handleRefusedDay} onHover={handleHover} isHeld={isHeld} isBlocked={isBlocked}
                {...(isPackageDay ? { isPackageDay } : {})}
                {...(isOwnStay ? { isOwnStay } : {})}
                {...(startRule ? { isClosed: startRule.isClosed, describeDay: startRule.describeDay, previewEnd: startRule.endFor } : {})} />
            ))}
          </div>
          {notices.length > 0 && <ul className="season-notes" aria-label={t('booking.dates.seasonNotices')}>{notices.map((notice) => <li key={notice}><Icon name="sun" />{notice}</li>)}</ul>}
          <div className="legends is-inline"><span className="weekend-legend"><i className="holiday-ring" />{t('booking.dates.holidayLegend')}</span>{startRule !== undefined && <span className="weekend-legend"><i className="startable-sample">1</i>{t('booking.dates.startableLegend')}</span>}{packageDays !== undefined && packageDays.size > 0 && <span className="weekend-legend"><i className="package-sample">1</i>{t('booking.dates.packageLegend')}</span>}{ownStayDays.size > 0 && <span className="weekend-legend"><i className="own-sample">1</i>{t('booking.dates.ownStayLegend')}</span>}</div>
          <div className="popover-foot">
            <div className="legends"><span className="weekend-legend"><i className="holiday-ring" />{t('booking.dates.holidayLegend')}</span>{startRule !== undefined && <span className="weekend-legend"><i className="startable-sample">1</i>{t('booking.dates.startableLegend')}</span>}{packageDays !== undefined && packageDays.size > 0 && <span className="weekend-legend"><i className="package-sample">1</i>{t('booking.dates.packageLegend')}</span>}{ownStayDays.size > 0 && <span className="weekend-legend"><i className="own-sample">1</i>{t('booking.dates.ownStayLegend')}</span>}</div>
            <strong>{isSingleDate ? (checkIn === undefined ? t('booking.dates.tapDate') : '') : summaryOf(checkIn, checkOut)}</strong>
            <div className="foot-actions">
              <button type="button" className="btn btn-ghost btn-small" onClick={handleClear}>{t('booking.dates.clear')}</button>
              <button type="button" className="btn btn-primary btn-small" disabled={!isComplete} onClick={handleClose}>{t('booking.dates.done')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
