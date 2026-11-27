// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';

import { MAXIMUM_ADULTS, MAXIMUM_CHILDREN, MONTHS_OPTIONS, isBabyAt, partyTotal, withAdults, withAge, withChildren, withCrib, withMonths, type PartyDraft, type PartyErrors, type PartyLimits } from '../../lib/party';
import { CribSwitch } from './CribSwitch';
import { Icon } from './Icon';
import { PartyIcon, type PartyIconKind } from './PartyIcon';
import { SelectMenu, type SelectOption } from './SelectMenu';

const MONTH_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Meses (opcional)' }, ...MONTHS_OPTIONS.map((month) => ({ id: month, label: month === '1' ? '1 mês' : `${month} meses` }))];
const AGE_OPTIONS: readonly SelectOption[] = [
  { id: '', label: 'Idade' }, ...Array.from({ length: 18 }, (_unused, age) => ({ id: String(age), label: `${age === 0 ? 'Menos de 1 ano' : age === 1 ? '1 ano' : `${age} anos`}${age <= 2 ? ' · bebê' : ''}` })),
];

type PartyFieldsProps = {
  readonly idPrefix: string;
  readonly party: PartyDraft;
  readonly errors: PartyErrors;
  readonly limits?: PartyLimits;
  readonly onChange: (party: PartyDraft) => void;
};

type CountStepperProps = {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly icon: PartyIconKind;
  readonly value: number;
  readonly minimum: number;
  readonly isMaximum: boolean;
  readonly onChange: (value: number) => void;
};

const HOLD_DELAY_MILLISECONDS = 450;
const HOLD_INTERVAL_MILLISECONDS = 70;

// Holding a button repeats the step, so a group of thirty is not thirty clicks; a plain click still steps once.
function useHoldToRepeat(step: () => void) {
  const stepRef = useRef(step);
  stepRef.current = step;
  const timer = useRef<number | undefined>(undefined);
  const didRepeat = useRef(false);
  function stop(): void {
    window.clearTimeout(timer.current);
    window.clearInterval(timer.current);
  }
  return {
    onPointerDown: () => {
      didRepeat.current = false;
      timer.current = window.setTimeout(() => {
        didRepeat.current = true;
        timer.current = window.setInterval(() => stepRef.current(), HOLD_INTERVAL_MILLISECONDS);
      }, HOLD_DELAY_MILLISECONDS);
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onClick: () => { if (!didRepeat.current) stepRef.current(); didRepeat.current = false; },
  };
}

function CountStepper({ id, label, hint, icon, value, minimum, isMaximum, onChange }: CountStepperProps): ReactNode {
  const less = useHoldToRepeat(() => onChange(value - 1));
  const more = useHoldToRepeat(() => onChange(value + 1));
  return (
    <div className="stepper-row party-stepper">
      <span className="stepper-icon"><PartyIcon kind={icon} /></span>
      <div className="stepper-text"><strong id={`${id}Label`}>{label}</strong><small>{hint}</small></div>
      <div className="stepper" role="group" aria-labelledby={`${id}Label`}>
        <button type="button" className="icon-button" aria-label={`Menos ${label.toLowerCase()}`} disabled={value <= minimum} {...less}><Icon name="minus" /></button>
        <output className="stepper-count" id={id} aria-live="polite">{value}</output>
        <button type="button" className="icon-button" aria-label={`Mais ${label.toLowerCase()}`} disabled={isMaximum} {...more}><Icon name="plus" /></button>
      </div>
    </div>
  );
}

// "Adultos" and "Crianças" steppers, the total, and the age of each child right below: the same block in every booking form.
export function PartyFields({ idPrefix, party, errors, limits, onChange }: PartyFieldsProps): ReactNode {
  const total = partyTotal(party);
  const maximum = limits?.maximum !== undefined && limits.maximum > 0 ? limits.maximum : undefined;
  const isFull = maximum !== undefined && total >= maximum;
  const rule = limits?.minimum !== undefined && limits.minimum > 1 && maximum !== undefined ? `O pacote aceita de ${limits.minimum} a ${maximum} pessoas.`
    : maximum !== undefined ? `O pacote comporta até ${maximum} pessoas.` : limits?.minimum !== undefined && limits.minimum > 1 ? `O pacote pede ao menos ${limits.minimum} pessoas.` : undefined;
  return (
    <fieldset className="form-field party-fields" id={`${idPrefix}Party`} tabIndex={-1}>
      <legend><Icon name="users" />Quem vai</legend>
      <CountStepper id={`${idPrefix}Adults`} label="Adultos" hint="18 anos ou mais" icon="adult" value={party.adults} minimum={1} isMaximum={isFull || party.adults >= MAXIMUM_ADULTS}
        onChange={(adults) => onChange(withAdults({ party, adults }))} />
      <CountStepper id={`${idPrefix}Children`} label="Crianças" hint="Até 17 anos; de 0 a 2 anos é bebê" icon="child" value={party.children} minimum={0} isMaximum={isFull || party.children >= MAXIMUM_CHILDREN}
        onChange={(children) => onChange(withChildren({ party, children }))} />
      {party.children > 0 && (
        <div className="party-ages" id={`${idPrefix}Ages`} tabIndex={-1}>
          {party.ages.map((age, index) => {
            const isBaby = isBabyAt({ party, index });
            const ordinal = party.ages.filter((_other, other) => other <= index && isBabyAt({ party, index: other }) === isBaby).length;
            const name = isBaby ? `Bebê ${ordinal}` : `Criança ${ordinal}`;
            return (
              <div key={index} className={`party-age${isBaby ? ' is-baby' : ''}`}>
                <span className="party-age-label" id={`${idPrefix}Age${index}Label`}><PartyIcon kind={isBaby ? 'baby' : 'child'} />Idade — {name}</span>
                <SelectMenu id={`${idPrefix}Age${index}`} label={`Idade — ${name}`} value={age} options={AGE_OPTIONS} onChange={(next) => onChange(withAge({ party, index, age: next }))} />
                {age === '0' && <SelectMenu id={`${idPrefix}Months${index}`} label={`Meses — ${name}`} value={party.months[index] ?? ''} options={MONTH_OPTIONS} onChange={(months) => onChange(withMonths({ party, index, months }))} />}
                {isBaby && <CribSwitch id={`${idPrefix}Crib${index}`} label="Precisa de berço?" isOn={party.cribs[index] ?? false} onChange={(isNeeded) => onChange(withCrib({ party, index, isNeeded }))} />}
              </div>
            );
          })}
        </div>
      )}
      <p className="party-total" role="status"><Icon name="check-circle" /><span><strong>{total} {total === 1 ? 'pessoa' : 'pessoas'}</strong> · {party.adults} {party.adults === 1 ? 'adulto' : 'adultos'} · {party.children} {party.children === 1 ? 'criança' : 'crianças'}</span></p>
      {rule !== undefined && <small className="field-hint">{rule}</small>}
      <span className="field-error" id={`${idPrefix}PartyError`} role="alert">{errors.total ?? errors.ages ?? ''}</span>
    </fieldset>
  );
}
