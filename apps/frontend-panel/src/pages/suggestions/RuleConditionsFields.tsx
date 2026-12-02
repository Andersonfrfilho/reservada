// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { AGE_SUBJECT, PARTY_SHAPES, PARTY_SHAPE_LABEL, SUGGESTION_KINDS, SUGGESTION_KIND_LABEL, type AgeSubject, type PartyShape, type SuggestionConditions, type SuggestionReservationKind } from '@/lib/suggestions';
import { ZODIAC_LABEL, ZODIAC_SIGNS, type ZodiacSign } from '@/lib/birthday';
import { GENDER_LABEL, GENDERS, OCCASION_KINDS, OCCASION_LABEL, type Gender, type OccasionKind } from '@/lib/welcome';
import { Field, Toggle } from '@/ui/Field';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';
import { SelectMenu } from '@/ui/SelectMenu';

const SUBJECT_OPTIONS = [{ id: AGE_SUBJECT.BOOKER, label: 'Quem reserva' }, { id: AGE_SUBJECT.ANY_COMPANION, label: 'Algum acompanhante' }];
const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTH_OPTIONS = MONTH_NAMES.map((label, index) => ({ id: String(index + 1), label }));

type RuleConditionsFieldsProps = {
  conditions: SuggestionConditions;
  packageOptions: readonly { id: string; label: string }[];
  onChange: (conditions: SuggestionConditions) => void;
};

function toNumber(value: string): number | undefined { return value === '' ? undefined : Number(value); }

// Every condition is optional and they all have to hold together; empty = does not filter.
export function RuleConditionsFields({ conditions, packageOptions, onChange }: RuleConditionsFieldsProps): ReactNode {
  const age = conditions.age ?? { subject: AGE_SUBJECT.BOOKER };
  const setAge = (next: { subject: AgeSubject; min?: number | undefined; max?: number | undefined }) => onChange({ ...conditions, age: next });
  return (
    <div className="form-grid">
      <Field label="Idade de" hint="Calculada no dia da entrada.">
        {(props) => <SelectMenu id={props.id} label="Idade de" value={age.subject} options={SUBJECT_OPTIONS} onChange={(value) => setAge({ ...age, subject: value as AgeSubject })} />}
      </Field>
      <div className="rule-age-row is-wide">
        <Field label="Idade mínima">{(props) => <input {...props} type="number" inputMode="numeric" min={0} max={120} value={age.min ?? ''} onChange={(event) => setAge({ ...age, min: toNumber(event.target.value) })} />}</Field>
        <Field label="Idade máxima">{(props) => <input {...props} type="number" inputMode="numeric" min={0} max={120} value={age.max ?? ''} onChange={(event) => setAge({ ...age, max: toNumber(event.target.value) })} />}</Field>
      </div>
      <div className="is-wide"><Toggle label="Alguém faz aniversário durante a estadia" isChecked={conditions.birthdayDuringStay === true} onChange={(isChecked) => onChange({ ...conditions, birthdayDuringStay: isChecked })} /></div>
      <Field label="Signo" hint="De quem reserva ou de algum acompanhante com data de nascimento.">
        {(props) => <MultiSelectMenu id={props.id} label="Signo" options={ZODIAC_SIGNS.map((sign) => ({ id: sign, label: ZODIAC_LABEL[sign] }))} values={conditions.signs ?? []} onChange={(values) => onChange({ ...conditions, signs: values as ZodiacSign[] })} />}
      </Field>
      <Field label="Ocasião especial">
        {(props) => <MultiSelectMenu id={props.id} label="Ocasião" options={OCCASION_KINDS.map((kind) => ({ id: kind, label: OCCASION_LABEL[kind] }))} values={conditions.occasionKinds ?? []} onChange={(values) => onChange({ ...conditions, occasionKinds: values as OccasionKind[] })} />}
      </Field>
      <Field label="Gênero de quem reserva" hint="Só vale se o hóspede informou.">
        {(props) => <MultiSelectMenu id={props.id} label="Gênero" options={GENDERS.map((gender) => ({ id: gender, label: GENDER_LABEL[gender] }))} values={conditions.genders ?? []} onChange={(values) => onChange({ ...conditions, genders: values as Gender[] })} />}
      </Field>
      <Field label="Composição do grupo" hint="Casal = 2 adultos e nenhuma criança; grupo = 3 adultos ou mais.">
        {(props) => <MultiSelectMenu id={props.id} label="Composição" options={PARTY_SHAPES.map((shape) => ({ id: shape, label: PARTY_SHAPE_LABEL[shape] }))} values={conditions.partyShapes ?? []} onChange={(values) => onChange({ ...conditions, partyShapes: values as PartyShape[] })} />}
      </Field>
      <Field label="Tipo de reserva">
        {(props) => <MultiSelectMenu id={props.id} label="Tipo" options={SUGGESTION_KINDS.map((kind) => ({ id: kind, label: SUGGESTION_KIND_LABEL[kind] }))} values={conditions.kinds ?? []} onChange={(values) => onChange({ ...conditions, kinds: values as SuggestionReservationKind[] })} />}
      </Field>
      <Field label="Pacotes específicos" hint="Vazio = qualquer pacote.">
        {(props) => <MultiSelectMenu id={props.id} label="Pacotes" options={packageOptions} values={conditions.packageIds ?? []} onChange={(values) => onChange({ ...conditions, packageIds: values })} />}
      </Field>
      <Field label="Meses do ano" hint="Pelo mês da entrada.">
        {(props) => <MultiSelectMenu id={props.id} label="Meses" options={MONTH_OPTIONS} values={(conditions.months ?? []).map(String)} onChange={(values) => onChange({ ...conditions, months: values.map(Number) })} />}
      </Field>
    </div>
  );
}
