// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';

import { usePopover } from './dateRange/usePopover';
import { PopoverPortal } from './popover/PopoverPortal';
import { useAnchoredPosition } from './popover/useAnchoredPosition';
import { formatTime, parseTypedTime } from './timeInput';
import './timeInput.css';

type TimeInputProps = {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly 'aria-label': string;
};

const HOURS = Array.from({ length: 24 }, (_unused, hour) => hour);
const MINUTES = Array.from({ length: 12 }, (_unused, step) => step * 5);

// 24h time field (pt-BR, never AM/PM): type "12", "12h" or "12:30", or pick hour and minute in the popover.
export function TimeInput({ value, onChange, disabled = false, 'aria-label': ariaLabel }: TimeInputProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, panelRef);
  useAnchoredPosition({ anchorRef: rootRef, panelRef, isOpen: popover.isOpen, shouldMatchWidth: false });
  const [typed, setTyped] = useState(value);
  const [isInvalid, setIsInvalid] = useState(false);
  const [hourText = '00', minuteText = '00'] = (parseTypedTime(value) ?? '00:00').split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);

  useEffect(() => { setTyped(value); setIsInvalid(false); }, [value]);

  function commitTyped(): void {
    const parsed = parseTypedTime(typed);
    if (parsed === undefined) { setIsInvalid(true); return; }
    setIsInvalid(false);
    setTyped(parsed);
    if (parsed !== value) onChange(parsed);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') { event.preventDefault(); commitTyped(); popover.close(); }
    else if (event.key === 'ArrowDown' && !popover.isOpen) { event.preventDefault(); popover.toggle(); }
    else if (event.key === 'Tab') popover.close();
  }

  return (
    <div className="time-input" ref={rootRef}>
      <input type="text" inputMode="numeric" autoComplete="off" placeholder="00:00" maxLength={5} aria-label={ariaLabel} aria-invalid={isInvalid}
        aria-haspopup="dialog" aria-expanded={popover.isOpen} value={typed} disabled={disabled}
        onChange={(event) => setTyped(event.target.value)} onBlur={commitTyped} onKeyDown={handleKeyDown} />
      <button type="button" className="time-input-toggle" aria-label={`${ariaLabel}: escolher no relógio`} disabled={disabled} onClick={popover.toggle}><Icon name="clock" /></button>
      {popover.isOpen ? (
        <PopoverPortal anchorRef={rootRef}>
          <div className="anchored-popover time-input-popover" role="dialog" aria-label={ariaLabel} ref={panelRef}>
            <ul role="listbox" aria-label="Hora">
              {HOURS.map((option) => (
                <li key={option}><button type="button" role="option" aria-selected={option === hour} className={option === hour ? 'is-selected' : undefined}
                  onClick={() => onChange(formatTime(option, minute))}>{String(option).padStart(2, '0')}</button></li>
              ))}
            </ul>
            <ul role="listbox" aria-label="Minuto">
              {MINUTES.map((option) => (
                <li key={option}><button type="button" role="option" aria-selected={option === minute} className={option === minute ? 'is-selected' : undefined}
                  onClick={() => { onChange(formatTime(hour, option)); popover.close(); }}>{String(option).padStart(2, '0')}</button></li>
              ))}
            </ul>
          </div>
        </PopoverPortal>
      ) : null}
    </div>
  );
}
