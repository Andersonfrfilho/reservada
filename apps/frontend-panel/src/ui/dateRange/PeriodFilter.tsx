// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';

import { addDays, parseIso, toIso, today } from './dateHelpers';
import { DateRangeMonth } from './DateRangeMonth';
import { formatBrazilianDate, isCompleteDateText, isoToBrazilian, isSamePeriod, listPeriodQuickPicks, maskDateInput, parseBrazilianDate } from './periodHelpers';
import { useMediaQuery } from './useMediaQuery';
import { usePopover } from './usePopover';
import { PopoverPortal } from '../popover/PopoverPortal';
import { useAnchoredPosition } from '../popover/useAnchoredPosition';
import { useScrollLock } from './useScrollLock';
import './dateRange.css';
import './periodFilter.css';

const WIDE_QUERY = '(min-width: 860px)';
const KEY_STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const INVALID_DATE_MESSAGE = 'Data inválida. Use dia/mês/ano, por exemplo 25/12/2026.';
const INCOMPLETE_DATE_MESSAGE = 'Complete a data: dd/mm/aaaa.';
const REVERSED_MESSAGE = 'A data final vem antes da inicial.';

type PeriodEdge = 'from' | 'to';
export type Period = { readonly from: string; readonly to: string };

type PeriodFilterProps = {
  readonly id: string;
  readonly label: string;
  readonly period: Period;
  readonly onChange: (period: Period) => void;
};

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

// List filter for a period: two masked dd/mm/aaaa fields (validated, the first hands focus to the second when complete)
// plus the prototype's calendar popover with quick picks. Both ends are inclusive days.
export function PeriodFilter({ id, label, period, onChange }: PeriodFilterProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const errorId = useId();
  const popover = usePopover(rootRef, popoverRef);
  const isWide = useMediaQuery(WIDE_QUERY);
  useAnchoredPosition({ anchorRef: rootRef, panelRef: popoverRef, isOpen: popover.isOpen, isEnabled: isWide, shouldMatchWidth: false, maxHeight: Infinity });
  const [texts, setTexts] = useState({ from: isoToBrazilian(period.from), to: isoToBrazilian(period.to) });
  const [errors, setErrors] = useState<Partial<Record<PeriodEdge, string>>>({});
  const fromDate = parseIso(period.from);
  const toDate = parseIso(period.to);
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(fromDate ?? today()));
  const [focusDate, setFocusDate] = useState(() => fromDate ?? today());
  const [pickEdge, setPickEdge] = useState<PeriodEdge>('from');
  const [hover, setHover] = useState<Date | undefined>(undefined);
  const monthCount = isWide ? 2 : 1;
  const errorMessage = errors.from ?? errors.to;
  useScrollLock(popover.isOpen && !isWide);

  useEffect(() => {
    setTexts({ from: isoToBrazilian(period.from), to: isoToBrazilian(period.to) });
    setErrors({});
  }, [period.from, period.to]);

  useEffect(() => {
    if (popover.isOpen) popoverRef.current?.querySelector<HTMLElement>(`[data-iso="${toIso(focusDate)}"]`)?.focus();
  }, [popover.isOpen, focusDate, viewMonth]);

  function setError(edge: PeriodEdge, message: string | undefined): void {
    setErrors((current) => (message === undefined ? Object.fromEntries(Object.entries(current).filter(([key]) => key !== edge)) : { ...current, [edge]: message }));
  }

  function handleTextChange(edge: PeriodEdge, rawValue: string): void {
    const text = maskDateInput(rawValue);
    setTexts((current) => ({ ...current, [edge]: text }));
    setError(edge, undefined);
    if (text === '') return onChange({ ...period, [edge]: '' });
    if (!isCompleteDateText(text)) return;
    const date = parseBrazilianDate(text);
    if (date === undefined) return setError(edge, INVALID_DATE_MESSAGE);
    const iso = toIso(date);
    const other = edge === 'from' ? period.to : period.from;
    const isReversed = other !== '' && (edge === 'from' ? iso > other : iso < other);
    if (isReversed) return setError(edge, REVERSED_MESSAGE);
    onChange({ ...period, [edge]: iso });
    if (edge === 'from') toRef.current?.focus();
  }

  function handleBlur(edge: PeriodEdge): void {
    const text = texts[edge];
    if (text !== '' && !isCompleteDateText(text)) setError(edge, INCOMPLETE_DATE_MESSAGE);
  }

  function handleClose(): void {
    popover.close();
    triggerRef.current?.focus();
  }

  function handleToggle(): void {
    if (!popover.isOpen) {
      setFocusDate(fromDate ?? today());
      setViewMonth(startOfMonth(fromDate ?? today()));
      setPickEdge('from');
      setHover(undefined);
    }
    popover.toggle();
  }

  function handlePick(date: Date): void {
    setFocusDate(date);
    if (pickEdge === 'to' && fromDate !== undefined && date >= fromDate) {
      onChange({ from: period.from, to: toIso(date) });
      setPickEdge('from');
      setHover(undefined);
      return;
    }
    setPickEdge('to');
    onChange({ from: toIso(date), to: '' });
  }

  function handleQuickPick(from: Date, to: Date): void {
    setFocusDate(from);
    setViewMonth(startOfMonth(from));
    setPickEdge('from');
    onChange({ from: toIso(from), to: toIso(to) });
  }

  function handleClear(): void {
    setPickEdge('from');
    onChange({ from: '', to: '' });
  }

  function handleDayKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const step = KEY_STEPS[event.key];
    if (step === undefined || !(event.target as HTMLElement).classList.contains('day')) return;
    event.preventDefault();
    const target = addDays(focusDate, step);
    setFocusDate(target);
    if (target < viewMonth || target >= addMonths(viewMonth, monthCount)) setViewMonth(startOfMonth(target));
  }

  function handleRootKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'Escape' || !popover.isOpen) return;
    event.stopPropagation();
    handleClose();
  }

  const isSingleDay = period.from !== '' && period.from === period.to;
  const selection = { checkIn: fromDate, checkOut: isSingleDay ? undefined : toDate, hover: pickEdge === 'to' ? hover : undefined, focusDate };
  const hasPeriod = period.from !== '' || period.to !== '';
  return (
    <div className="field period-field" role="group" aria-labelledby={`${id}-label`}>
      <span className="field-label" id={`${id}-label`}>{label}</span>
      <div className="date-range period-filter" ref={rootRef} onKeyDown={handleRootKeyDown}>
        <div className="period-inputs">
          {(['from', 'to'] as const).map((edge, index) => (
            <div key={edge} className="period-input-wrap">
              {index === 1 ? <Icon name="arrow-right" className="period-arrow" /> : null}
              <label className={errors[edge] === undefined ? 'period-input' : 'period-input has-error'}>
                <span>{edge === 'from' ? 'De' : 'Até'}</span>
                <input ref={edge === 'from' ? fromRef : toRef} id={edge === 'from' ? id : `${id}-to`} type="text" inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa"
                  maxLength={10} value={texts[edge]} aria-invalid={errors[edge] !== undefined} aria-describedby={errors[edge] === undefined ? undefined : errorId}
                  aria-label={edge === 'from' ? `${label}: data inicial` : `${label}: data final`}
                  onChange={(event) => handleTextChange(edge, event.target.value)} onBlur={() => handleBlur(edge)} />
              </label>
            </div>
          ))}
          <button type="button" className="period-calendar" ref={triggerRef} aria-haspopup="dialog" aria-expanded={popover.isOpen} aria-label="Abrir calendário" onClick={handleToggle}>
            <Icon name="calendar" />
          </button>
        </div>
        {errorMessage === undefined ? null : <small id={errorId} className="field-error" role="alert">{errorMessage}</small>}
        {popover.isOpen && (
          <PopoverPortal anchorRef={rootRef} hostClassName="date-range period-filter">
          <div className="popover-scrim" onClick={handleClose} />
            <div className="popover date-popover" role="dialog" aria-label={`Escolher o período: ${label}`} aria-modal={!isWide} ref={popoverRef} onKeyDown={handleDayKeyDown}>
              <div className="popover-head">
                <div className="range-tabs">
                  <button type="button" className={pickEdge === 'from' ? 'range-tab is-active' : 'range-tab'} onClick={() => setPickEdge('from')}>
                    <small>De</small><strong>{fromDate === undefined ? 'Escolher' : formatBrazilianDate(fromDate)}</strong>
                  </button>
                  <Icon name="arrow-right" />
                  <button type="button" className={pickEdge === 'to' ? 'range-tab is-active' : 'range-tab'} disabled={fromDate === undefined} onClick={() => setPickEdge('to')}>
                    <small>Até</small><strong>{toDate === undefined ? 'Escolher' : formatBrazilianDate(toDate)}</strong>
                  </button>
                </div>
                <div className="month-nav">
                  <button type="button" className="icon-button" aria-label="Mês anterior" onClick={() => setViewMonth((current) => addMonths(current, -1))}><Icon name="chevron-left" /></button>
                  <button type="button" className="icon-button" aria-label="Próximo mês" onClick={() => setViewMonth((current) => addMonths(current, 1))}><Icon name="chevron-right" /></button>
                </div>
              </div>
              <div className="quick-picks" role="group" aria-label="Atalhos de período">
                {listPeriodQuickPicks().map((pick) => (
                  <button key={pick.id} type="button" className="quick-pick" aria-pressed={isSamePeriod(pick, period.from, period.to)} onClick={() => handleQuickPick(pick.from, pick.to)}>
                    <strong>{pick.label}</strong>
                  </button>
                ))}
              </div>
              <div className="months" onMouseLeave={() => setHover(undefined)}>
                {Array.from({ length: monthCount }, (_, index) => addMonths(viewMonth, index)).map((monthStart) => (
                  <DateRangeMonth key={monthStart.getTime()} monthStart={monthStart} selection={selection} onPick={handlePick} onHover={setHover} isPastAllowed />
                ))}
              </div>
              <div className="popover-foot">
                <div className="legends"><span className="weekend-legend"><i className="holiday-ring" />Feriado</span></div>
                <div className="foot-actions">
                  <button type="button" className="btn btn-secondary btn-small" disabled={!hasPeriod} onClick={handleClear}>Limpar</button>
                  <button type="button" className="btn btn-primary btn-small" onClick={handleClose}>Pronto</button>
                </div>
              </div>
            </div>
          </PopoverPortal>
        )}
      </div>
    </div>
  );
}
