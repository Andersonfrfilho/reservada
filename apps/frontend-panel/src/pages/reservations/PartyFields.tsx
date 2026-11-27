// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { MAXIMUM_ADULTS, MAXIMUM_CHILDREN, partyTotal, withAdults, withAge, withChildren, type PartyDraft, type PartyErrors } from '@/lib/party';
import { describeChildAge } from '@/lib/companions';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { Stepper } from '@/ui/Stepper';

const AGE_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Idade' }, ...Array.from({ length: 18 }, (_unused, age) => ({ id: String(age), label: describeChildAge(age) }))];

type PartyFieldsProps = { party: PartyDraft; errors: PartyErrors; onChange: (party: PartyDraft) => void };

// "Adultos" and "Crianças" steppers, the total and the age of each child: the same block in every form that takes people.
export function PartyFields({ party, errors, onChange }: PartyFieldsProps): ReactNode {
  const total = partyTotal(party);
  return (
    <fieldset className="party-fields" id="reservationParty" tabIndex={-1}>
      <legend><Icon name="users" />Quem vai</legend>
      <div className="party-steppers">
        <Stepper label="Adultos" hint="18 anos ou mais" value={party.adults} minimum={1} maximum={MAXIMUM_ADULTS} unit={(value) => (value === 1 ? 'adulto' : 'adultos')} onChange={(adults) => onChange(withAdults({ party, adults }))} />
        <Stepper label="Crianças" hint="Até 17 anos" value={party.children} minimum={0} maximum={MAXIMUM_CHILDREN} unit={(value) => (value === 1 ? 'criança' : 'crianças')} onChange={(children) => onChange(withChildren({ party, children }))} />
      </div>
      {party.children > 0 ? (
        <div className="party-ages">
          {party.ages.map((age, index) => (
            <Field key={index} label={`Idade da criança ${index + 1}`}>
              {(props) => <SelectMenu id={props.id} label={`Idade da criança ${index + 1}`} value={age} options={AGE_OPTIONS} onChange={(next) => onChange(withAge({ party, index, age: next }))} />}
            </Field>
          ))}
        </div>
      ) : null}
      <p className="party-total" role="status"><Icon name="check" /><span><strong>{total} {total === 1 ? 'pessoa' : 'pessoas'}</strong> · {party.adults} {party.adults === 1 ? 'adulto' : 'adultos'} · {party.children} {party.children === 1 ? 'criança' : 'crianças'}</span></p>
      {errors.total || errors.ages ? <p className="form-error" role="alert">{errors.total ?? errors.ages}</p> : null}
    </fieldset>
  );
}
