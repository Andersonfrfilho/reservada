// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';

import { useDateRange, type DateRange } from '../hooks/useDateRange';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { usePopover } from '../hooks/usePopover';
import { diffInDays, formatDayMonth, formatRangeLabel, pluralize } from '../stayDates';
import { Icon } from './Icon';
import { MonthGrid } from './MonthGrid';

type DatesFieldProps = { readonly label: string; readonly range: DateRange; readonly onChange: (range: DateRange) => void };

// docs/preview/assets/date-range-picker.js: trigger + popover with Entrada/Saída tabs, months and Limpar/Pronto.
export function DatesField({ label, range, onChange }: DatesFieldProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef);
  const isWide = useMediaQuery('(min-width: 860px)');
  const controls = useDateRange(range);
  const monthCount = isWide ? 2 : 1;
  const nights = range.checkIn !== undefined && range.checkOut !== undefined ? diffInDays(range.checkIn, range.checkOut) : 0;
  const value = formatRangeLabel(range.checkIn, range.checkOut);
  return (
    <div className="field" id="datesField" ref={rootRef}>
      <span className="field-label" id="datesLabel"><Icon name="calendar" />{label}</span>
      <button type="button" className="field-trigger" aria-haspopup="dialog" aria-expanded={popover.isOpen} aria-labelledby="datesLabel datesValue" onClick={popover.toggle}>
        <Icon name="calendar" />
        <span className={value === '' ? 'field-value is-placeholder' : 'field-value'} id="datesValue">{value === '' ? 'Escolha as datas' : value}</span>
        <Icon name="chevron-down" className="icon-chevron" />
      </button>
      {popover.isOpen && <div className="popover-scrim" onClick={popover.close} />}
      {popover.isOpen && (
        <div className="popover date-popover" role="dialog" aria-label="Escolher datas">
          <div className="popover-head">
            <div className="range-tabs">
              <button type="button" className={controls.edge === 'in' ? 'range-tab is-active' : 'range-tab'} onClick={() => controls.setEdge('in')}>
                <small>Entrada</small><strong>{range.checkIn === undefined ? '—' : formatDayMonth(range.checkIn)}</strong>
              </button>
              <Icon name="arrow-right" />
              <button type="button" className={controls.edge === 'out' ? 'range-tab is-active' : 'range-tab'} disabled={range.checkIn === undefined} onClick={() => controls.setEdge('out')}>
                <small>Saída</small><strong>{range.checkOut === undefined ? '—' : formatDayMonth(range.checkOut)}</strong>
              </button>
            </div>
            <div className="month-nav">
              <button type="button" className="icon-button" aria-label="Mês anterior" disabled={!controls.canGoBack} onClick={() => controls.moveMonth(-1)}><Icon name="chevron-left" /></button>
              <button type="button" className="icon-button" aria-label="Próximo mês" onClick={() => controls.moveMonth(1)}><Icon name="chevron-right" /></button>
            </div>
          </div>
          <div className="months">
            {Array.from({ length: monthCount }, (_, index) => {
              const monthStart = new Date(controls.viewMonth.getFullYear(), controls.viewMonth.getMonth() + index, 1);
              return <MonthGrid key={monthStart.getTime()} monthStart={monthStart} checkIn={range.checkIn} checkOut={range.checkOut} onPick={(date) => onChange(controls.pick(date))} />;
            })}
          </div>
          <div className="popover-foot">
            <strong>{nights > 0 ? pluralize(nights, 'noite', 'noites') : 'Escolha a saída'}</strong>
            <div className="foot-actions">
              <button type="button" className="btn btn-ghost btn-small" onClick={() => onChange({ checkIn: undefined, checkOut: undefined })}>Limpar</button>
              <button type="button" className="btn btn-primary btn-small" onClick={popover.close}>Pronto</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
