// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';

import { addDays, formatDayMonth, parseIso, toIso, today } from './dateHelpers';
import { DateRangeMonth } from './DateRangeMonth';
import { useMediaQuery } from './useMediaQuery';
import { usePopover } from './usePopover';
import { PopoverPortal } from '../popover/PopoverPortal';
import { useAnchoredPosition } from '../popover/useAnchoredPosition';
import { useScrollLock } from './useScrollLock';
import './dateRange.css';

const WIDE_QUERY = '(min-width: 860px)';
const CLOSE_DELAY_MS = 200;
const KEY_STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

type SingleDatePickerProps = {
  readonly id: string;
  readonly value: string;
  readonly onChange: (isoDate: string) => void;
  readonly isInvalid?: boolean;
  readonly describedBy?: string | undefined;
  readonly placeholder?: string;
  readonly isPastAllowed?: boolean;
};

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

// Single-month variant of the prototype picker (same trigger, popover, month grid and holidays) for one date: filters, start/end dates.
export function SingleDatePicker({ id, value, onChange, isInvalid = false, describedBy, placeholder = 'Escolha a data', isPastAllowed = false }: SingleDatePickerProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, popoverRef);
  const isWide = useMediaQuery(WIDE_QUERY);
  useAnchoredPosition({ anchorRef: rootRef, panelRef: popoverRef, isOpen: popover.isOpen, isEnabled: isWide, shouldMatchWidth: false, maxHeight: Infinity });
  const selected = parseIso(value);
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(selected ?? today()));
  const [focusDate, setFocusDate] = useState(() => selected ?? today());
  const label = selected === undefined ? '' : formatDayMonth(selected);
  useScrollLock(popover.isOpen && !isWide);

  useEffect(() => {
    if (popover.isOpen) popoverRef.current?.querySelector<HTMLElement>(`[data-iso="${toIso(focusDate)}"]`)?.focus();
  }, [popover.isOpen, focusDate, viewMonth]);

  function handleToggle(): void {
    if (!popover.isOpen) {
      setFocusDate(selected ?? today());
      setViewMonth(startOfMonth(selected ?? today()));
    }
    popover.toggle();
  }

  function handleClose(): void {
    popover.close();
    triggerRef.current?.focus();
  }

  function handlePick(date: Date): void {
    setFocusDate(date);
    onChange(toIso(date));
    window.setTimeout(handleClose, CLOSE_DELAY_MS);
  }

  function handleClear(): void {
    onChange('');
    handleClose();
  }

  function handleDayKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const step = KEY_STEPS[event.key];
    if (step === undefined || !(event.target as HTMLElement).classList.contains('day')) return;
    event.preventDefault();
    const next = addDays(focusDate, step);
    const target = !isPastAllowed && next < today() ? today() : next;
    setFocusDate(target);
    if (target < viewMonth || target >= addMonths(viewMonth, 1)) setViewMonth(startOfMonth(target));
  }

  function handleRootKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'Escape' || !popover.isOpen) return;
    event.stopPropagation();
    handleClose();
  }

  return (
    <div className="date-range" ref={rootRef} onKeyDown={handleRootKeyDown}>
      <button type="button" className="field-trigger" id={id} ref={triggerRef} data-trigger aria-haspopup="dialog" aria-expanded={popover.isOpen}
        aria-describedby={describedBy} aria-invalid={isInvalid} onClick={handleToggle}>
        <Icon name="calendar" />
        <span className={label === '' ? 'field-value is-placeholder' : 'field-value'} id={`${id}Value`}>{label === '' ? placeholder : label}</span>
        <Icon name="chevron-down" className="icon-chevron" />
      </button>
      {popover.isOpen && (
        <PopoverPortal anchorRef={rootRef} hostClassName="date-range">
        <div className="popover-scrim" onClick={handleClose} />
          <div className="popover date-popover is-single" role="dialog" aria-label="Escolher a data" aria-modal={!isWide} ref={popoverRef} onKeyDown={handleDayKeyDown}>
            <div className="popover-head">
              <div className="range-tabs">
                <span className="range-tab is-active"><small>Data</small><strong>{selected === undefined ? 'Escolher' : formatDayMonth(selected)}</strong></span>
              </div>
              <div className="month-nav">
                <button type="button" className="icon-button" aria-label="Mês anterior" disabled={!isPastAllowed && viewMonth <= startOfMonth(today())} onClick={() => setViewMonth((current) => addMonths(current, -1))}><Icon name="chevron-left" /></button>
                <button type="button" className="icon-button" aria-label="Próximo mês" onClick={() => setViewMonth((current) => addMonths(current, 1))}><Icon name="chevron-right" /></button>
              </div>
            </div>
            <div className="months">
              <DateRangeMonth monthStart={viewMonth} selection={{ checkIn: selected, checkOut: undefined, hover: undefined, focusDate }} onPick={handlePick} onHover={() => undefined} isPastAllowed={isPastAllowed} />
            </div>
            <div className="popover-foot">
              <div className="legends"><span className="weekend-legend"><i className="holiday-ring" />Feriado</span></div>
              <div className="foot-actions">
                <button type="button" className="btn btn-secondary btn-small" onClick={handleClear}>Limpar</button>
                <button type="button" className="btn btn-primary btn-small" onClick={handleClose}>Pronto</button>
              </div>
            </div>
          </div>
        </PopoverPortal>
      )}
    </div>
  );
}
