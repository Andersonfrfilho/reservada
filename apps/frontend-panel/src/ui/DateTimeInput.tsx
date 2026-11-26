// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { SingleDatePicker } from './dateRange/SingleDatePicker';
import { TimeInput } from './TimeInput';
import './dateTimeInput.css';

const DEFAULT_TIME = '09:00';

type DateTimeInputProps = {
  readonly id: string;
  readonly label: string;
  // `YYYY-MM-DDTHH:mm` (local time, 24h) or empty: same shape as the native datetime-local value, so SDKs can swap one for the other.
  readonly value: string;
  readonly onChange: (value: string) => void;
};

// Date (panel picker) + 24h time (panel TimeInput) in the prototype visual, replacing the native datetime-local control.
export function DateTimeInput({ id, label, value, onChange }: DateTimeInputProps): ReactNode {
  const [datePart = '', timePart = ''] = value.split('T');
  const [pendingTime, setPendingTime] = useState(DEFAULT_TIME);
  const time = timePart || pendingTime;

  function handleDateChange(isoDate: string): void {
    onChange(isoDate ? `${isoDate}T${time}` : '');
  }

  function handleTimeChange(nextTime: string): void {
    setPendingTime(nextTime);
    if (datePart) onChange(`${datePart}T${nextTime}`);
  }

  return (
    <div className="adc-field">
      <label htmlFor={id}>{label}</label>
      <div className="date-time-input">
        <SingleDatePicker id={id} value={datePart} onChange={handleDateChange} placeholder="Escolha a data" />
        <TimeInput value={time} onChange={handleTimeChange} aria-label={`${label}: hora`} />
      </div>
    </div>
  );
}
