// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';

import { addDays, diffInDays, formatDayMonth, formatRangeLabel, pluralize, toIso, today, type DateRange } from './dateHelpers';
import { listQuickPicks, type QuickPick } from './dateRangeQuickPicks';
import { DateRangeMonth } from './DateRangeMonth';
import { useMediaQuery } from './useMediaQuery';
import { usePopover } from './usePopover';
import { PopoverPortal } from '../popover/PopoverPortal';
import { useAnchoredPosition } from '../popover/useAnchoredPosition';
import { useScrollLock } from './useScrollLock';
import './dateRange.css';

const WIDE_QUERY = '(min-width: 860px)';
const CLOSE_DELAY_MS = 260;
const KEY_STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

type DateRangePickerProps = {
  readonly id: string;
  readonly isInvalid?: boolean;
  readonly describedBy?: string | undefined;
  readonly range: DateRange;
  readonly onChange: (range: DateRange) => void;
  readonly isCheckOutOptional?: boolean;
};

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function summaryOf(checkIn: Date | undefined, checkOut: Date | undefined): string {
  if (checkIn !== undefined && checkOut !== undefined) return pluralize(diffInDays(checkIn, checkOut), 'noite', 'noites');
  return checkIn === undefined ? 'Toque na entrada' : 'Agora a saída';
}

// The prototype's date range picker (docs/preview date-range-picker.js + date-range-markup.js): trigger, Entrada/Saída
// tabs, quick picks, months with national holidays, hover preview and a bottom sheet on narrow screens.
export function DateRangePicker({ id, isInvalid = false, describedBy, range, onChange, isCheckOutOptional = false }: DateRangePickerProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, popoverRef);
  const isWide = useMediaQuery(WIDE_QUERY);
  useAnchoredPosition({ anchorRef: rootRef, panelRef: popoverRef, isOpen: popover.isOpen, isEnabled: isWide, shouldMatchWidth: false, maxHeight: Infinity });
  const { checkIn, checkOut } = range;
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(checkIn ?? today()));
  const [focusDate, setFocusDate] = useState(() => checkIn ?? today());
  const [hover, setHover] = useState<Date | undefined>(undefined);
  const [edge, setEdge] = useState<'in' | 'out'>('in');
  const picks = useMemo<readonly QuickPick[]>(() => (popover.isOpen ? listQuickPicks() : []), [popover.isOpen]);
  const monthCount = isWide ? 2 : 1;
  const isComplete = checkIn !== undefined && (checkOut !== undefined || isCheckOutOptional);
  const value = formatRangeLabel(checkIn, checkOut);
  useScrollLock(popover.isOpen && !isWide);

  useEffect(() => {
    if (popover.isOpen) popoverRef.current?.querySelector<HTMLElement>(`[data-iso="${toIso(focusDate)}"]`)?.focus();
  }, [popover.isOpen, focusDate, viewMonth]);

  function handleToggle(): void {
    if (!popover.isOpen) {
      setFocusDate(checkIn ?? today());
      setViewMonth(startOfMonth(checkIn ?? today()));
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
    window.setTimeout(handleClose, CLOSE_DELAY_MS);
  }

  function handlePick(date: Date): void {
    setFocusDate(date);
    if (edge === 'out' && checkIn !== undefined && date > checkIn) return commit({ checkIn, checkOut: date });
    setEdge('out');
    onChange({ checkIn: date, checkOut: undefined });
  }

  function handleQuickPick(pick: QuickPick): void {
    setFocusDate(pick.checkIn);
    setViewMonth(startOfMonth(pick.checkIn));
    commit({ checkIn: pick.checkIn, checkOut: pick.checkOut });
  }

  function handleNavigate(delta: number): void {
    setViewMonth((current) => addMonths(current, delta));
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

  const selection = { checkIn, checkOut, hover, focusDate };
  return (
    <div className="date-range" ref={rootRef} onKeyDown={handleRootKeyDown}>
      <button type="button" className="field-trigger" id={id} ref={triggerRef} data-trigger aria-haspopup="dialog" aria-expanded={popover.isOpen}
        aria-describedby={describedBy} aria-invalid={isInvalid} onClick={handleToggle}>
        <Icon name="calendar" />
        <span className={value === '' ? 'field-value is-placeholder' : 'field-value'} id={`${id}Value`}>{value === '' ? 'Escolha as datas' : value}</span>
        <Icon name="chevron-down" className="icon-chevron" />
      </button>
      {popover.isOpen && (
        <PopoverPortal anchorRef={rootRef} hostClassName="date-range">
        <div className="popover-scrim" onClick={handleClose} />
          <div className="popover date-popover" role="dialog" aria-label="Escolher datas de entrada e saída" aria-modal={!isWide} ref={popoverRef} onKeyDown={handleDayKeyDown}>
            <div className="popover-head">
              <div className="range-tabs">
                <button type="button" className={edge === 'in' ? 'range-tab is-active' : 'range-tab'} onClick={() => setEdge('in')}>
                  <small>{isCheckOutOptional ? 'Data' : 'Entrada'}</small><strong>{checkIn === undefined ? 'Escolher' : formatDayMonth(checkIn)}</strong>
                </button>
                <Icon name="arrow-right" />
                <button type="button" className={edge === 'out' ? 'range-tab is-active' : 'range-tab'} disabled={checkIn === undefined} onClick={() => setEdge('out')}>
                  <small>{isCheckOutOptional ? 'Até' : 'Saída'}</small><strong>{checkOut === undefined ? 'Escolher' : formatDayMonth(checkOut)}</strong>
                </button>
              </div>
              <div className="month-nav">
                <button type="button" className="icon-button" aria-label="Mês anterior" disabled={viewMonth <= startOfMonth(today())} onClick={() => handleNavigate(-1)}><Icon name="chevron-left" /></button>
                <button type="button" className="icon-button" aria-label="Próximo mês" onClick={() => handleNavigate(1)}><Icon name="chevron-right" /></button>
              </div>
            </div>
            <div className="quick-picks" role="group" aria-label="Sugestões de datas">
              {picks.map((pick) => {
                const isSelected = checkIn !== undefined && checkOut !== undefined && diffInDays(pick.checkIn, checkIn) === 0 && diffInDays(pick.checkOut, checkOut) === 0;
                return (
                  <button key={toIso(pick.checkIn)} type="button" className="quick-pick" aria-pressed={isSelected} onClick={() => handleQuickPick(pick)}>
                    <Icon name={pick.icon} />
                    <span><strong>{pick.label}</strong><small>{formatRangeLabel(pick.checkIn, pick.checkOut)}</small></span>
                  </button>
                );
              })}
            </div>
            <div className="months" onMouseLeave={() => setHover(undefined)}>
              {Array.from({ length: monthCount }, (_, index) => addMonths(viewMonth, index)).map((monthStart) => (
                <DateRangeMonth key={monthStart.getTime()} monthStart={monthStart} selection={selection} onPick={handlePick} onHover={handleHover} />
              ))}
            </div>
            <div className="popover-foot">
              <div className="legends"><span className="weekend-legend"><i className="holiday-ring" />Feriado</span></div>
              <strong>{summaryOf(checkIn, checkOut)}</strong>
              <div className="foot-actions">
                <button type="button" className="btn btn-secondary btn-small" onClick={handleClear}>Limpar</button>
                <button type="button" className="btn btn-primary btn-small" disabled={!isComplete} onClick={handleClose}>Pronto</button>
              </div>
            </div>
          </div>
        </PopoverPortal>
      )}
    </div>
  );
}
