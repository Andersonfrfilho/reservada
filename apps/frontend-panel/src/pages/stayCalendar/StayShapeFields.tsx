// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { StayRuleShape } from '@/api/stayRulesApi';
import { Field } from '@/ui/Field';
import { SelectMenu } from '@/ui/SelectMenu';

import { OptionalStepper } from '../catalog/packageRules/OptionalStepper';
import { WeekdayToggles } from '../catalog/packageRules/WeekdayToggles';
import '@/styles/packageRules.css';

const MAXIMUM_NIGHTS = 30;
const END_MODE = { WEEKDAY: 'weekday', NIGHTS: 'nights', PACKAGE: 'package' } as const;
const END_OPTIONS = [
  { id: END_MODE.WEEKDAY, label: 'Saída num dia fixo' },
  { id: END_MODE.NIGHTS, label: 'Número fixo de diárias' },
  { id: END_MODE.PACKAGE, label: 'Como no pacote' },
];
const WEEKDAY_OPTIONS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'].map((label, day) => ({ id: String(day), label }));
const SUNDAY = 0;
const DEFAULT_NIGHTS = 2;

const pluralNights = (value: number): string => (value === 1 ? 'diária' : 'diárias');

type StayShapeFieldsProps = { readonly shape: StayRuleShape; readonly onChange: (shape: StayRuleShape) => void };

function endModeOf(shape: StayRuleShape): string {
  if (shape.endWeekday !== null) return END_MODE.WEEKDAY;
  return shape.nights !== null ? END_MODE.NIGHTS : END_MODE.PACKAGE;
}

// Arrival days, how the stay ends and the minimum: the rule of a season or of a special date.
export function StayShapeFields({ shape, onChange }: StayShapeFieldsProps): ReactNode {
  const endMode = endModeOf(shape);

  function handleEndMode(value: string): void {
    if (value === END_MODE.WEEKDAY) return onChange({ ...shape, endWeekday: shape.endWeekday ?? SUNDAY, nights: null });
    if (value === END_MODE.NIGHTS) return onChange({ ...shape, endWeekday: null, nights: shape.nights ?? DEFAULT_NIGHTS });
    onChange({ ...shape, endWeekday: null, nights: null });
  }

  return (
    <>
      <div className="field">
        <span className="field-label">Dias em que a entrada pode ser</span>
        <WeekdayToggles label="Dias de entrada" values={shape.startWeekdays} onChange={(startWeekdays) => onChange({ ...shape, startWeekdays })} />
        <small>Nenhum marcado: qualquer dia.</small>
      </div>
      <div className="form-grid">
        <Field label="Como a estadia termina" hint={endMode === END_MODE.PACKAGE ? 'Vale a duração do pacote.' : 'Vale para quem chega na temporada.'}>
          {(props) => <SelectMenu id={props.id} label="Como a estadia termina" value={endMode} options={END_OPTIONS} onChange={handleEndMode} />}
        </Field>
        {endMode === END_MODE.WEEKDAY ? (
          <Field label="Dia da saída" hint="Quem chega antes fica até esse dia.">
            {(props) => <SelectMenu id={props.id} label="Dia da saída" value={String(shape.endWeekday ?? SUNDAY)} options={WEEKDAY_OPTIONS} onChange={(value) => onChange({ ...shape, endWeekday: Number(value) })} />}
          </Field>
        ) : null}
        {endMode === END_MODE.NIGHTS ? (
          <OptionalStepper label="Diárias" hint="A saída é calculada sozinha." value={shape.nights} maximum={MAXIMUM_NIGHTS} emptyLabel="como no pacote" unit={pluralNights}
            onChange={(nights) => onChange({ ...shape, nights })} />
        ) : null}
      </div>
      <OptionalStepper label="Mínimo de diárias" hint="Vazio: sem mínimo." value={shape.minNights} maximum={MAXIMUM_NIGHTS} emptyLabel="sem mínimo" unit={pluralNights}
        onChange={(minNights) => onChange({ ...shape, minNights })} />
    </>
  );
}
