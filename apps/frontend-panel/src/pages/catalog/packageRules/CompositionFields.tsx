// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { PackagePricing } from '@/api/packageRulesApi';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';

import { MoneyInput } from './MoneyInput';
import { OptionalNumberField } from './OptionalNumberField';

type Composition = NonNullable<PackagePricing['composition']>;
type CompositionFieldsProps = { readonly pricing: PackagePricing; readonly onChange: (pricing: PackagePricing) => void };

const DEFAULT_COMPOSITION: Composition = { adultsBase: [{ adults: 2, cents: 0 }], childRules: [], childEachCents: 0, babyCents: 0, petCents: 0 };

// Price by who comes (adults, children, babies, pet): replaces the profiles for the estimate when switched on.
export function CompositionFields({ pricing, onChange }: CompositionFieldsProps): ReactNode {
  const composition = pricing.composition;
  function setComposition(next: Composition | undefined): void {
    const { composition: _removed, ...rest } = pricing;
    onChange(next ? { ...rest, composition: next } : rest);
  }
  if (!composition) {
    return <Toggle label="Cobrar pela composição do grupo (adultos, crianças, bebês e pet)" isChecked={false} onChange={() => setComposition(DEFAULT_COMPOSITION)} />;
  }
  const update = (changes: Partial<Composition>) => setComposition({ ...composition, ...changes });
  return (
    <div className="item-list">
      <Toggle label="Cobrar pela composição do grupo (adultos, crianças, bebês e pet)" isChecked onChange={() => setComposition(undefined)} />
      <p className="hint">O valor sai de quem vai: adultos, crianças, bebês e pet. Isso substitui os perfis na estimativa; o limite de pessoas vem do pacote.</p>
      {composition.adultsBase.map((entry, index) => (
        <div className="item-row rules-profile" key={index}>
          <OptionalNumberField label="Adultos" hint="Sem crianças" value={entry.adults} onChange={(adults) => update({ adultsBase: composition.adultsBase.map((item, position) => (position === index ? { ...item, adults: adults ?? 1 } : item)) })} />
          <Field label="Valor da estadia">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={entry.cents} onChange={(cents) => update({ adultsBase: composition.adultsBase.map((item, position) => (position === index ? { ...item, cents } : item)) })} />}</Field>
          <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover ${entry.adults} adultos`} onClick={() => update({ adultsBase: composition.adultsBase.filter((_item, position) => position !== index) })}><Icon name="trash" />Remover</button>
        </div>
      ))}
      <button type="button" className="btn btn-secondary btn-small" onClick={() => update({ adultsBase: [...composition.adultsBase, { adults: Math.max(...composition.adultsBase.map((entry) => entry.adults), 1) + 1, cents: 0 }] })}><Icon name="plus" />Adicionar número de adultos</button>
      <Field label="Cada adulto além da lista" hint="Vazio = grupos maiores falam com a equipe">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={composition.extraAdultCents ?? 0} onChange={(cents) => update({ extraAdultCents: cents > 0 ? cents : undefined })} />}</Field>
      {composition.childRules.map((rule, index) => (
        <div className="item-row rules-profile" key={index}>
          <OptionalNumberField label="Com adultos" hint="Quantos adultos" value={rule.whenAdults} onChange={(whenAdults) => update({ childRules: composition.childRules.map((item, position) => (position === index ? { ...item, whenAdults: whenAdults ?? 1 } : item)) })} />
          <OptionalNumberField label="Até crianças" hint="Valor fixo para até esse número" value={rule.upToChildren} onChange={(upToChildren) => update({ childRules: composition.childRules.map((item, position) => (position === index ? { ...item, upToChildren: upToChildren ?? 1 } : item)) })} />
          <Field label="Valor fixo das crianças">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={rule.flatCents} onChange={(flatCents) => update({ childRules: composition.childRules.map((item, position) => (position === index ? { ...item, flatCents } : item)) })} />}</Field>
          <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover regra de crianças ${index + 1}`} onClick={() => update({ childRules: composition.childRules.filter((_item, position) => position !== index) })}><Icon name="trash" />Remover</button>
        </div>
      ))}
      <button type="button" className="btn btn-secondary btn-small" onClick={() => update({ childRules: [...composition.childRules, { whenAdults: 2, upToChildren: 2, flatCents: 0 }] })}><Icon name="plus" />Adicionar valor fixo de crianças</button>
      <div className="item-row rules-profile">
        <Field label="Criança (demais casos)" hint="Cada criança">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={composition.childEachCents} onChange={(childEachCents) => update({ childEachCents })} />}</Field>
        <Field label="Bebê (0 a 2 anos)" hint="Zero = não paga">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={composition.babyCents} onChange={(babyCents) => update({ babyCents })} />}</Field>
        <Field label="Pet" hint="Zero = não pergunta">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={composition.petCents} onChange={(petCents) => update({ petCents })} />}</Field>
      </div>
    </div>
  );
}
