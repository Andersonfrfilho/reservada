// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useGuest } from '../../context/GuestContext';
import type { TableBookingForm } from '../../hooks/useTableBookingForm';
import { isValidCpf, maskCpf } from '../../lib/cpf';
import { t } from '../../i18n/messages';
import { focusNext } from '../../lib/focusNext';
import { maskPhone } from '../../lib/phoneMask';
import { MAXIMUM_TABLE_PEOPLE } from '../../lib/tableBookingValidation';
import type { PublicBusinessHours } from '../../api/types';
import { describeOpenIntervals, isClosedOn, type TimePeriod } from '../../lib/tableHours';
import { parseIso, toIso } from '../stayDates';
import { CompanionsAccordion } from './CompanionsAccordion';
import { WelcomeFields } from './WelcomeFields';
import { PartyOffersOptIn } from './PartyOffersOptIn';
import { DateRangePicker } from './DateRangePicker';
import { PartyFields } from './PartyFields';
import { Icon } from './Icon';
import { PortalField } from './PortalField';

const PHONE_FULL_LENGTH = 11;

type TableBookingTableStepProps = {
  readonly form: TableBookingForm;
  readonly hours: PublicBusinessHours | undefined;
  readonly periods: readonly TimePeriod[];
  readonly onDateChange: (date: string) => void;
  readonly onTimeChange: (time: string) => void;
};

// Step 1: the table itself (day, time, people) and who is booking.
export function TableBookingTableStep({ form, hours, periods, onDateChange, onTimeChange }: TableBookingTableStepProps): ReactNode {
  const { guest } = useGuest();
  const { values, errors } = form;
  const date = parseIso(values.date);
  const dayHint = date === undefined ? undefined : t('table.tableStep.openingHours', { hours: describeOpenIntervals({ hours, date }) });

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
        <DateRangePicker id="tableDate" label={t('table.tableStep.day')} range={{ checkIn: date, checkOut: undefined }} isSingleDate isCompact
          isDayClosed={(day) => isClosedOn({ hours, date: day })} onChange={(next) => onDateChange(next.checkIn === undefined ? '' : toIso(next.checkIn))} />
        <span className="field-error" id="dateError" role="alert">{errors.date ?? ''}</span>
        {dayHint !== undefined && <small className="field-hint"><Icon name="clock" />{dayHint}</small>}
      </div>
      <div className="form-field order-day">
        <span className="field-label" id="tableTimeLabel"><Icon name="clock" />{t('table.tableStep.time')}</span>
        {date === undefined || periods.length === 0 ? (
          <p className="dish-hint" id="tableTime" tabIndex={-1}><Icon name="clock" />{t(date === undefined ? 'table.tableStep.chooseDayFirst' : 'table.tableStep.noTimes')}</p>
        ) : (
          <div className="time-periods" id="tableTime" tabIndex={-1} role="group" aria-labelledby="tableTimeLabel">
            {periods.map((period) => (
              <div className="time-period" key={period.label} role="group" aria-label={period.label === '' ? undefined : period.label}>
                {period.label !== '' && <span className="time-period-label">{period.label}</span>}
                <div className="day-chips">
                  {period.times.map((slot) => <button key={slot} type="button" className="filter-pill" aria-pressed={values.time === slot} onClick={() => onTimeChange(slot)}>{slot}</button>)}
                </div>
              </div>
            ))}
          </div>
        )}
        <span className="field-error" id="tableTimeError" role="alert">{errors.time ?? ''}</span>
      </div>
      <div className="order-party">
        <PartyFields idPrefix="table" party={form.partyState.party} errors={form.partyState.partyErrors} limits={{ maximum: MAXIMUM_TABLE_PEOPLE }} onChange={form.partyState.setParty} />
        <CompanionsAccordion idPrefix="table" drafts={form.partyState.drafts} errors={form.partyState.companionErrors} isCompany={false} months={form.partyState.party.months} onChange={form.partyState.setDrafts} onPickHistory={form.partyState.applyHistoryEntry} />
        <WelcomeFields idPrefix="table" welcome={form.partyState.welcome} errors={form.partyState.welcomeErrors} onChange={form.partyState.setWelcome} />
      </div>
      <PortalField id="guestName" label={t('table.tableStep.name')} icon="user" error={errors.guestName}>
        <input id="guestName" autoComplete="name" value={values.guestName} aria-invalid={errors.guestName !== undefined} aria-describedby="guestNameError" onChange={(event) => form.setField('guestName', event.target.value)} />
      </PortalField>
      <PortalField id="guestPhone" label={t('table.tableStep.phone')} icon="phone" error={errors.guestPhone}>
        <input id="guestPhone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" value={values.guestPhone} aria-invalid={errors.guestPhone !== undefined} aria-describedby="guestPhoneError" onChange={(event) => handlePhoneChange(event.target.value)} />
      </PortalField>
      <PortalField id="guestEmail" label={t('table.tableStep.email')} icon="mail" hint={t('table.tableStep.emailHint')} error={errors.guestEmail}>
        <input id="guestEmail" type="email" autoComplete="email" value={values.guestEmail} aria-invalid={errors.guestEmail !== undefined} aria-describedby="guestEmailError" onChange={(event) => form.setField('guestEmail', event.target.value)} />
      </PortalField>
      {guest === undefined && (
        <PortalField id="guestCpf" label="CPF" icon="lock" hint={t('table.tableStep.cpfHint')} error={errors.guestCpf}>
          <input id="guestCpf" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={values.guestCpf} aria-invalid={errors.guestCpf !== undefined} aria-describedby="guestCpfError" onChange={(event) => handleCpfChange(event.target.value)} />
        </PortalField>
      )}
      <PartyOffersOptIn idPrefix="table" partyState={form.partyState} kind="restaurant" packageId="" checkIn={values.date} checkOut="" />
      <div className="order-notes">
        <PortalField id="notes" label={t('table.tableStep.message')} icon="message" hint={t('table.tableStep.optional')} error={undefined}>
          <textarea id="notes" rows={3} maxLength={1000} value={values.notes} onChange={(event) => form.setField('notes', event.target.value)} />
        </PortalField>
      </div>
    </div>
  );
}
