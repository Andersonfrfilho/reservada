// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { tNodes } from '../../i18n/tNodes';
import { describeOpenIntervals, isClosedOn, listTimeSlots } from '../../lib/tableHours';
import { useBusinessHours } from '../hooks/useBusinessHours';
import { formatFullDate, parseIso } from '../stayDates';
import { DateRangePicker } from './DateRangePicker';
import { Icon } from './Icon';

type RescheduleTableFieldsProps = {
  readonly current: { readonly checkIn: string; readonly time: string };
  readonly date: Date | undefined;
  readonly time: string;
  readonly onDateChange: (date: Date | undefined) => void;
  readonly onTimeChange: (time: string) => void;
};

export function RescheduleTableFields({ current, date, time, onDateChange, onTimeChange }: RescheduleTableFieldsProps): ReactNode {
  const hours = useBusinessHours();
  const slots = useMemo(() => (date === undefined ? [] : listTimeSlots({ hours, date, now: new Date() })), [hours, date]);
  const currentDay = parseIso(current.checkIn);
  return (
    <>
      <p className="reschedule-current"><Icon name="utensils" /><span>{tNodes('reservation.reschedule.now', { value: <strong>{t('reservation.reschedule.dateAtTime', { date: currentDay === undefined ? '' : formatFullDate(currentDay), time: current.time })}</strong> })}</span></p>
      <div className="form-field">
        <DateRangePicker id="rescheduleDay" label={t('reservation.reschedule.newDay')} range={{ checkIn: date, checkOut: undefined }} isSingleDate isCompact
          isDayClosed={(day) => isClosedOn({ hours, date: day })} onChange={(next) => onDateChange(next.checkIn)} />
        {date !== undefined && <small className="field-hint"><Icon name="clock" />{t('table.tableStep.openingHours', { hours: describeOpenIntervals({ hours, date }) })}</small>}
      </div>
      <div className="form-field">
        <span className="field-label" id="rescheduleTimeLabel"><Icon name="clock" />{t('table.tableStep.time')}</span>
        <div className="day-chips" role="group" aria-labelledby="rescheduleTimeLabel">
          {date === undefined && <small className="field-hint">{t('reservation.reschedule.chooseDayFirst')}</small>}
          {slots.map((slot) => <button key={slot} type="button" className="filter-pill" aria-pressed={time === slot} onClick={() => onTimeChange(slot)}>{slot}</button>)}
        </div>
      </div>
    </>
  );
}
