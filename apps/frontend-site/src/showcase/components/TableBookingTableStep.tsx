// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useGuest } from '../../context/GuestContext';
import type { TableBookingForm } from '../../hooks/useTableBookingForm';
import { isValidCpf, maskCpf } from '../../lib/cpf';
import { focusNext } from '../../lib/focusNext';
import { maskPhone } from '../../lib/phoneMask';
import { MAXIMUM_TABLE_PEOPLE } from '../../lib/tableBookingValidation';
import type { PublicBusinessHours } from '../../api/types';
import { describeOpenIntervals, isClosedOn } from '../../lib/tableHours';
import { parseIso, toIso } from '../stayDates';
import { DateRangePicker } from './DateRangePicker';
import { Icon } from './Icon';
import { PortalField } from './PortalField';

const PHONE_FULL_LENGTH = 11;

type TableBookingTableStepProps = {
  readonly form: TableBookingForm;
  readonly hours: PublicBusinessHours | undefined;
  readonly slots: readonly string[];
  readonly onDateChange: (date: string) => void;
  readonly onTimeChange: (time: string) => void;
};

// Step 1: the table itself (day, time, people) and who is booking.
export function TableBookingTableStep({ form, hours, slots, onDateChange, onTimeChange }: TableBookingTableStepProps): ReactNode {
  const { guest } = useGuest();
  const { values, errors } = form;
  const date = parseIso(values.date);
  const dayHint = date === undefined ? undefined : `Funcionamento: ${describeOpenIntervals({ hours, date })}`;

  function handlePhoneChange(raw: string): void {
    const masked = maskPhone(raw);
    form.setField('guestPhone', masked);
    if (masked.replace(/\D/g, '').length === PHONE_FULL_LENGTH && guest === undefined) focusNext('guestCpf');
  }

  function handleCpfChange(raw: string): void {
    const masked = maskCpf(raw);
    form.setField('guestCpf', masked);
    if (isValidCpf(masked)) focusNext('notes');
  }

  return (
    <div className="guest-form order-fields">
      <div className="form-field order-day">
        <DateRangePicker id="tableDate" label="Dia" range={{ checkIn: date, checkOut: undefined }} isSingleDate isCompact
          isDayClosed={(day) => isClosedOn({ hours, date: day })} onChange={(next) => onDateChange(next.checkIn === undefined ? '' : toIso(next.checkIn))} />
        <span className="field-error" id="dateError" role="alert">{errors.date ?? ''}</span>
        {dayHint !== undefined && <small className="field-hint"><Icon name="clock" />{dayHint}</small>}
      </div>
      <div className="form-field order-day">
        <span className="field-label" id="tableTimeLabel"><Icon name="clock" />Horário</span>
        {date === undefined || slots.length === 0 ? (
          <p className="dish-hint" id="tableTime" tabIndex={-1}><Icon name="clock" />{date === undefined ? 'Escolha o dia primeiro.' : 'Sem horários livres nesse dia.'}</p>
        ) : (
          <div className="day-chips" id="tableTime" tabIndex={-1} role="group" aria-labelledby="tableTimeLabel">
            {slots.map((slot) => <button key={slot} type="button" className="filter-pill" aria-pressed={values.time === slot} onClick={() => onTimeChange(slot)}>{slot}</button>)}
          </div>
        )}
        <span className="field-error" id="tableTimeError" role="alert">{errors.time ?? ''}</span>
      </div>
      <div className="form-field">
        <span className="field-label" id="peopleLabel"><Icon name="users" />Pessoas</span>
        <div className="people-stepper stepper" role="group" aria-labelledby="peopleLabel">
          <button type="button" className="icon-button" aria-label="Menos pessoas" disabled={values.people <= 1} onClick={() => form.setField('people', values.people - 1)}><Icon name="minus" /></button>
          <output className="stepper-count" id="people" aria-live="polite">{values.people}</output>
          <button type="button" className="icon-button" aria-label="Mais pessoas" disabled={values.people >= MAXIMUM_TABLE_PEOPLE} onClick={() => form.setField('people', values.people + 1)}><Icon name="plus" /></button>
        </div>
        <span className="field-error" id="peopleError" role="alert">{errors.people ?? ''}</span>
      </div>
      <PortalField id="guestName" label="Nome" icon="user" error={errors.guestName}>
        <input id="guestName" autoComplete="name" value={values.guestName} aria-invalid={errors.guestName !== undefined} aria-describedby="guestNameError" onChange={(event) => form.setField('guestName', event.target.value)} />
      </PortalField>
      <PortalField id="guestPhone" label="Telefone" icon="phone" error={errors.guestPhone}>
        <input id="guestPhone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" value={values.guestPhone} aria-invalid={errors.guestPhone !== undefined} aria-describedby="guestPhoneError" onChange={(event) => handlePhoneChange(event.target.value)} />
      </PortalField>
      <PortalField id="guestEmail" label="E-mail" icon="mail" hint="opcional — para receber a confirmação" error={errors.guestEmail}>
        <input id="guestEmail" type="email" autoComplete="email" value={values.guestEmail} aria-invalid={errors.guestEmail !== undefined} aria-describedby="guestEmailError" onChange={(event) => form.setField('guestEmail', event.target.value)} />
      </PortalField>
      {guest === undefined && (
        <PortalField id="guestCpf" label="CPF" icon="lock" hint="para você acompanhar o pedido" error={errors.guestCpf}>
          <input id="guestCpf" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={values.guestCpf} aria-invalid={errors.guestCpf !== undefined} aria-describedby="guestCpfError" onChange={(event) => handleCpfChange(event.target.value)} />
        </PortalField>
      )}
      <div className="order-notes">
        <PortalField id="notes" label="Mensagem" icon="message" hint="opcional" error={undefined}>
          <textarea id="notes" rows={3} maxLength={1000} value={values.notes} onChange={(event) => form.setField('notes', event.target.value)} />
        </PortalField>
      </div>
    </div>
  );
}
