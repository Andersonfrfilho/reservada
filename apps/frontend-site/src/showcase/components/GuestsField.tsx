// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { usePopover } from '../hooks/usePopover';
import { formatGuestsLabel } from '../stayDates';
import { Icon } from './Icon';

export type Guests = { readonly adults: number; readonly children: number };

const LIMITS = { adults: { min: 1, max: 12 }, children: { min: 0, max: 6 } } as const;
const STEPPERS = [
  { kind: 'adults', icon: 'user' },
  { kind: 'children', icon: 'baby' },
] as const;

type GuestsFieldProps = { readonly label: string; readonly guests: Guests; readonly onChange: (guests: Guests) => void };

// the prototype: adults and children steppers in a popover.
export function GuestsField({ label, guests, onChange }: GuestsFieldProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  const popover = usePopover(rootRef, undefined, { animateExit: true });
  return (
    <div className="field" id="guestsField" ref={rootRef}>
      <span className="field-label" id="guestsLabel"><Icon name="users" />{label}</span>
      <button type="button" className="field-trigger" aria-haspopup="dialog" aria-expanded={popover.isOpen} aria-labelledby="guestsLabel guestsValue" onClick={popover.toggle}>
        <Icon name="users" />
        <span className="field-value" id="guestsValue">{formatGuestsLabel(guests.adults, guests.children)}</span>
        <Icon name="chevron-down" className="icon-chevron" />
      </button>
      {popover.isOpen && (
        <div className={popover.isClosing ? 'popover guests-popover is-closing' : 'popover guests-popover'} role="dialog" aria-label={t('booking.guests.dialog')}>
          {STEPPERS.map((stepper) => (
            <div key={stepper.kind} className="stepper-row">
              <span className="stepper-icon"><Icon name={stepper.icon} /></span>
              <div className="stepper-text"><strong id={`${stepper.kind}Label`}>{t(`booking.guests.${stepper.kind}.label`)}</strong><small>{t(`booking.guests.${stepper.kind}.hint`)}</small></div>
              <div className="stepper" role="group" aria-labelledby={`${stepper.kind}Label`}>
                <button type="button" className="icon-button" aria-label={t(`booking.guests.${stepper.kind}.less`)} disabled={guests[stepper.kind] <= LIMITS[stepper.kind].min}
                  onClick={() => onChange({ ...guests, [stepper.kind]: guests[stepper.kind] - 1 })}><Icon name="minus" /></button>
                <output className="stepper-count" aria-live="polite">{guests[stepper.kind]}</output>
                <button type="button" className="icon-button" aria-label={t(`booking.guests.${stepper.kind}.more`)} disabled={guests[stepper.kind] >= LIMITS[stepper.kind].max}
                  onClick={() => onChange({ ...guests, [stepper.kind]: guests[stepper.kind] + 1 })}><Icon name="plus" /></button>
              </div>
            </div>
          ))}
          <button type="button" className="btn btn-primary btn-small guests-done" onClick={popover.close}>{t('booking.guests.done')}</button>
        </div>
      )}
    </div>
  );
}
