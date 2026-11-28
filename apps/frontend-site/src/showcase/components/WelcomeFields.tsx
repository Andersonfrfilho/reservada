// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { BIRTH_DATE_PURPOSE, OCCASION_KIND, OCCASION_LABEL, OCCASION_KINDS, MAXIMUM_LOVES_NOTE, MAXIMUM_OCCASION_NOTE, WELCOME_PURPOSE, type WelcomeDraft, type WelcomeErrors } from '../../lib/welcome';
import { parseIso, toIso } from '../stayDates';
import { BirthDateInput } from './BirthDateInput';
import { DateRangePicker } from './DateRangePicker';
import { GenderPicker } from './GenderPicker';
import { Icon } from './Icon';
import { PortalField } from './PortalField';
import { SelectMenu, type SelectOption } from './SelectMenu';

const OCCASION_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Nenhuma ocasião' }, ...OCCASION_KINDS.map((kind) => ({ id: kind, label: OCCASION_LABEL[kind] }))];

type WelcomeFieldsProps = {
  readonly idPrefix: string;
  readonly welcome: WelcomeDraft;
  readonly errors: WelcomeErrors;
  readonly onChange: (welcome: WelcomeDraft) => void;
};

function noteLabelOf(kind: WelcomeDraft['occasionKind']): string {
  return kind === OCCASION_KIND.BIRTHDAY ? 'De quem é o aniversário?' : 'Qual é a ocasião?';
}

// "Surpresa de boas-vindas": all optional, one collapsed section; the purpose of every answer is written next to it.
export function WelcomeFields({ idPrefix, welcome, errors, onChange }: WelcomeFieldsProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const isFilled = welcome.bookerGender !== '' || welcome.bookerBirthDate !== '' || welcome.occasionKind !== '' || welcome.lovesNote.trim() !== '';
  const hasError = Object.keys(errors).length > 0;
  const panelId = `${idPrefix}WelcomePanel`;
  const isOccasionOpen = isOpen || hasError;
  const asksNote = welcome.occasionKind === OCCASION_KIND.BIRTHDAY || welcome.occasionKind === OCCASION_KIND.OTHER;
  const asksDate = welcome.occasionKind !== '' && welcome.occasionKind !== OCCASION_KIND.HONEYMOON;
  return (
    <section className={`welcome-fields accordion-item${isOccasionOpen ? ' is-open' : ''}${hasError ? ' has-error' : ''}`} aria-labelledby={`${idPrefix}WelcomeTitle`}>
      <h4 className="accordion-heading">
        <button type="button" className="accordion-trigger" id={`${idPrefix}WelcomeTitle`} aria-expanded={isOccasionOpen} aria-controls={panelId} onClick={() => setIsOpen(!isOpen)}>
          <Icon name="sparkles" />
          <span className="accordion-title">Surpresa de boas-vindas</span>
          <span className={`accordion-chip${isFilled ? ' is-filled' : ''}${hasError ? ' is-error' : ''}`}>
            <Icon name={hasError ? 'x-circle' : isFilled ? 'check-circle' : 'edit'} />{hasError ? 'Confira' : isFilled ? 'Preenchido' : 'Opcional'}
          </span>
          <Icon name="chevron-down" className="accordion-chevron" />
        </button>
      </h4>
      <div className="accordion-panel" id={panelId} role="region" aria-labelledby={`${idPrefix}WelcomeTitle`} hidden={!isOccasionOpen}>
        <div className="guest-form companion-fields">
          <p className="booking-hint">{WELCOME_PURPOSE}.</p>
          <div className="form-field">
            <span className="field-label" id={`${idPrefix}GenderLabel`}><Icon name="user" />Seu gênero <em>opcional</em></span>
            <GenderPicker id={`${idPrefix}Gender`} label="Seu gênero" value={welcome.bookerGender} onChange={(bookerGender) => onChange({ ...welcome, bookerGender })} />
          </div>
          <PortalField id={`${idPrefix}BirthDate`} label="Sua data de nascimento" icon="calendar" hint="opcional" error={errors.bookerBirthDate}>
            <BirthDateInput id={`${idPrefix}BirthDate`} value={welcome.bookerBirthDate} nextId={`${idPrefix}Occasion`} isInvalid={errors.bookerBirthDate !== undefined} describedBy={`${idPrefix}BirthDateError`}
              onChange={(bookerBirthDate) => onChange({ ...welcome, bookerBirthDate })} />
            <small className="field-hint">{BIRTH_DATE_PURPOSE}</small>
          </PortalField>
          <div className="form-field">
            <span className="field-label" id={`${idPrefix}OccasionLabel`}><Icon name="party" />Ocasião especial <em>opcional</em></span>
            <SelectMenu id={`${idPrefix}Occasion`} label="Ocasião especial" value={welcome.occasionKind} options={OCCASION_OPTIONS}
              onChange={(kind) => onChange({ ...welcome, occasionKind: kind as WelcomeDraft['occasionKind'], ...(kind === '' ? { occasionNote: '', occasionDate: '' } : {}) })} />
          </div>
          {asksNote && (
            <PortalField id={`${idPrefix}OccasionNote`} label={noteLabelOf(welcome.occasionKind)} icon="edit" {...(welcome.occasionKind === OCCASION_KIND.BIRTHDAY ? { hint: 'opcional' } : {})} error={errors.occasionNote}>
              <input id={`${idPrefix}OccasionNote`} maxLength={MAXIMUM_OCCASION_NOTE} value={welcome.occasionNote} aria-invalid={errors.occasionNote !== undefined} aria-describedby={`${idPrefix}OccasionNoteError`}
                onChange={(event) => onChange({ ...welcome, occasionNote: event.target.value })} />
            </PortalField>
          )}
          {asksDate && (
            <div className="form-field">
              <DateRangePicker id={`${idPrefix}OccasionDate`} label="Data da ocasião (opcional)" range={{ checkIn: parseIso(welcome.occasionDate), checkOut: undefined }} isSingleDate isCompact
                onChange={(next) => onChange({ ...welcome, occasionDate: next.checkIn === undefined ? '' : toIso(next.checkIn) })} />
              <span className="field-error" id={`${idPrefix}OccasionDateError`} role="alert">{errors.occasionDate ?? ''}</span>
            </div>
          )}
          <PortalField id={`${idPrefix}Loves`} label="Algo que você ama?" icon="heart" hint="opcional" error={errors.lovesNote}>
            <input id={`${idPrefix}Loves`} maxLength={MAXIMUM_LOVES_NOTE} placeholder="Ex.: vinho tinto, chocolate" value={welcome.lovesNote} aria-invalid={errors.lovesNote !== undefined} aria-describedby={`${idPrefix}LovesError`}
              onChange={(event) => onChange({ ...welcome, lovesNote: event.target.value })} />
          </PortalField>
        </div>
      </div>
    </section>
  );
}
