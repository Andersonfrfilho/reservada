// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { MAXIMUM_LOVES_NOTE, MAXIMUM_OCCASION_NOTE, OCCASION_KIND, OCCASION_KINDS, OCCASION_LABEL, WELCOME_PURPOSE, type WelcomeDraft, type WelcomeErrors } from '@/lib/welcome';
import { BIRTH_DATE_PURPOSE } from '@/lib/birthday';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { SingleDatePicker } from '@/ui/dateRange/SingleDatePicker';

import { BirthDateInput } from './BirthDateInput';
import { GenderSelect } from './GenderSelect';

import '@/ui/accordion.css';

const OCCASION_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Nenhuma ocasião' }, ...OCCASION_KINDS.map((kind) => ({ id: kind, label: OCCASION_LABEL[kind] }))];

type WelcomeSectionProps = { welcome: WelcomeDraft; errors: WelcomeErrors; onChange: (welcome: WelcomeDraft) => void };

// "Surpresa de boas-vindas": gender of the booker, special occasion and what the guest loves, all optional and collapsed.
export function WelcomeSection({ welcome, errors, onChange }: WelcomeSectionProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const hasError = Object.keys(errors).length > 0;
  const isOpened = isOpen || hasError;
  const isFilled = welcome.bookerGender !== '' || welcome.bookerBirthDate !== '' || welcome.occasionKind !== '' || welcome.lovesNote.trim() !== '';
  const asksNote = welcome.occasionKind === OCCASION_KIND.BIRTHDAY || welcome.occasionKind === OCCASION_KIND.OTHER;
  const asksDate = welcome.occasionKind !== '' && welcome.occasionKind !== OCCASION_KIND.HONEYMOON;
  return (
    <section className="welcome-section" aria-label="Surpresa de boas-vindas">
      <ul className="accordion-list">
        <li className={`accordion-item${isOpened ? ' is-open' : ''}${hasError ? ' has-error' : ''}`}>
          <h4 className="accordion-heading">
            <button type="button" className="accordion-trigger" aria-expanded={isOpened} aria-controls="welcomePanel" onClick={() => setIsOpen(!isOpen)}>
              <Icon name="sparkles" />
              <span className="accordion-title">Surpresa de boas-vindas</span>
              <span className={`accordion-chip is-${hasError ? 'error' : isFilled ? 'done' : 'neutral'}`}><Icon name={hasError ? 'alert' : isFilled ? 'check' : 'edit'} />{hasError ? 'Confira' : isFilled ? 'Preenchido' : 'Opcional'}</span>
              <Icon name="down" />
            </button>
          </h4>
          <div className="accordion-panel" id="welcomePanel" role="region" hidden={!isOpened}>
            <p className="muted">{WELCOME_PURPOSE}.</p>
            <div className="form-grid">
              <Field label="Gênero de quem reserva (opcional)">
                {(props) => <GenderSelect id={props.id} label="Gênero de quem reserva" value={welcome.bookerGender} onChange={(bookerGender) => onChange({ ...welcome, bookerGender })} />}
              </Field>
              <Field label="Data de nascimento de quem reserva (opcional)" hint={BIRTH_DATE_PURPOSE} error={errors.bookerBirthDate}>
                {(props) => <BirthDateInput id={props.id} value={welcome.bookerBirthDate} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} onChange={(bookerBirthDate) => onChange({ ...welcome, bookerBirthDate })} />}
              </Field>
              <Field label="Ocasião especial (opcional)">
                {(props) => (
                  <SelectMenu id={props.id} label="Ocasião especial" value={welcome.occasionKind} options={OCCASION_OPTIONS}
                    onChange={(kind) => onChange({ ...welcome, occasionKind: kind as WelcomeDraft['occasionKind'], ...(kind === '' ? { occasionNote: '', occasionDate: '' } : {}) })} />
                )}
              </Field>
              {asksNote ? (
                <Field label={welcome.occasionKind === OCCASION_KIND.BIRTHDAY ? 'De quem é o aniversário? (opcional)' : 'Qual é a ocasião?'} error={errors.occasionNote}>
                  {(props) => <input {...props} value={welcome.occasionNote} maxLength={MAXIMUM_OCCASION_NOTE} onChange={(event) => onChange({ ...welcome, occasionNote: event.target.value })} />}
                </Field>
              ) : null}
              {asksDate ? (
                <Field label="Data da ocasião (opcional)" error={errors.occasionDate}>
                  {(props) => <SingleDatePicker id={props.id} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} value={welcome.occasionDate} onChange={(occasionDate) => onChange({ ...welcome, occasionDate })} isPastAllowed placeholder="Sem data" />}
                </Field>
              ) : null}
              <div className="is-wide">
                <Field label="Algo que o hóspede ama? (opcional)" hint="Ex.: vinho tinto, chocolate" error={errors.lovesNote}>
                  {(props) => <input {...props} value={welcome.lovesNote} maxLength={MAXIMUM_LOVES_NOTE} onChange={(event) => onChange({ ...welcome, lovesNote: event.target.value })} />}
                </Field>
              </div>
            </div>
          </div>
        </li>
      </ul>
    </section>
  );
}
