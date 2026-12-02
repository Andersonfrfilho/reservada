// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { MAXIMUM_ADULTS, MAXIMUM_CHILDREN, MONTHS_OPTIONS, isBabyAt, partyTotal, withAdults, withAge, withChildren, withCrib, withMonths, type PartyDraft, type PartyErrors } from '@/lib/party';
import { describeChildAge } from '@/lib/companions';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { Stepper } from '@/ui/Stepper';

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const AGE_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Idade' }, ...Array.from({ length: 18 }, (_unused, age) => ({ id: String(age), label: `${capitalize(describeChildAge({ age }))}${age <= 2 ? ' · bebê' : ''}` }))];
const MONTH_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Meses (opcional)' }, ...MONTHS_OPTIONS.map((month) => ({ id: month, label: month === '1' ? '1 mês' : `${month} meses` }))];

type PartyFieldsProps = { party: PartyDraft; errors: PartyErrors; onChange: (party: PartyDraft) => void };

// "Adultos" and "Crianças" steppers, the total and the age of each child: the same block in every form that takes people.
export function PartyFields({ party, errors, onChange }: PartyFieldsProps): ReactNode {
  const total = partyTotal(party);
  return (
    <fieldset className="party-fields" id="reservationParty" tabIndex={-1}>
      <legend><Icon name="users" />Quem vai</legend>
      <div className="party-steppers">
        <Stepper label="Adultos" hint="18 anos ou mais" value={party.adults} minimum={1} maximum={MAXIMUM_ADULTS} unit={(value) => (value === 1 ? 'adulto' : 'adultos')} onChange={(adults) => onChange(withAdults({ party, adults }))} />
        <Stepper label="Crianças" hint="Até 17 anos; de 0 a 2 anos é bebê" value={party.children} minimum={0} maximum={MAXIMUM_CHILDREN} unit={(value) => (value === 1 ? 'criança' : 'crianças')} onChange={(children) => onChange(withChildren({ party, children }))} />
      </div>
      {party.children > 0 ? (
        <div className="party-ages">
          {party.ages.map((age, index) => {
            const isBaby = isBabyAt({ party, index });
            const ordinal = party.ages.filter((_other, other) => other <= index && isBabyAt({ party, index: other }) === isBaby).length;
            const name = isBaby ? `Bebê ${ordinal}` : `Criança ${ordinal}`;
            return (
              <div key={index} className={isBaby ? 'party-age is-baby' : 'party-age'}>
                <Field label={`Idade — ${name}`}>
                  {(props) => <SelectMenu id={props.id} label={`Idade — ${name}`} value={age} options={AGE_OPTIONS} onChange={(next) => onChange(withAge({ party, index, age: next }))} />}
                </Field>
                {age === '0' ? (
                  <Field label={`Meses — ${name}`}>
                    {(props) => <SelectMenu id={props.id} label={`Meses — ${name}`} value={party.months[index] ?? ''} options={MONTH_OPTIONS} onChange={(months) => onChange(withMonths({ party, index, months }))} />}
                  </Field>
                ) : null}
                {isBaby ? <Toggle label="Precisa de berço?" isChecked={party.cribs[index] ?? false} onChange={(isNeeded) => onChange(withCrib({ party, index, isNeeded }))} /> : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <p className="party-total" role="status"><Icon name="check" /><span><strong>{total} {total === 1 ? 'pessoa' : 'pessoas'}</strong> · {party.adults} {party.adults === 1 ? 'adulto' : 'adultos'} · {party.children} {party.children === 1 ? 'criança' : 'crianças'}</span></p>
      {errors.total || errors.ages ? <p className="form-error" role="alert">{errors.total ?? errors.ages}</p> : null}
    </fieldset>
  );
}
