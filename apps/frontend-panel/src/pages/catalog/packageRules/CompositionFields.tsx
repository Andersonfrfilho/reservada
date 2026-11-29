// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { priceComposition } from '../../../../../api/src/shared/booking/packageBookingRules';
import type { PackagePricing } from '@/api/packageRulesApi';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';

import { MoneyInput } from './MoneyInput';
import { OptionalNumberField } from './OptionalNumberField';
import { PriceBreakdown } from './PriceBreakdown';

type Composition = NonNullable<PackagePricing['composition']>;
type CompositionFieldsProps = { readonly pricing: PackagePricing; readonly onChange: (pricing: PackagePricing) => void };

const DEFAULT_COMPOSITION: Composition = { baseAdults: 2, baseCents: 0, baseLabel: 'Casal', extraAdults: [], childRules: [], childEachCents: 0, babyCents: 0, petCents: 0 };
const TOGGLE_LABEL = 'Cobrar pela composição do grupo (adultos, crianças, bebês e pet)';

// What a sample group would pay, from the values being edited: the same breakdown the guest sees in the bot and on the site.
function CompositionPreview({ composition }: { readonly composition: Composition }): ReactNode {
  const [adults, setAdults] = useState<number | null>(composition.baseAdults);
  const [children, setChildren] = useState<number | null>(1);
  const [babies, setBabies] = useState<number | null>(null);
  const [hasPet, setHasPet] = useState(false);
  const quote = priceComposition({ composition, party: { adults: adults ?? 0, children: (children ?? 0) + (babies ?? 0), babies: babies ?? 0, hasPet } });
  return (
    <div className="item-row rules-profile composition-preview">
      <OptionalNumberField label="Simular: adultos" hint="Grupo de exemplo" value={adults} onChange={setAdults} />
      <OptionalNumberField label="Crianças" hint="3 a 17 anos" value={children} onChange={setChildren} />
      <OptionalNumberField label="Bebês" hint="0 a 2 anos" value={babies} onChange={setBabies} />
      <Toggle label="Com pet" isChecked={hasPet} onChange={setHasPet} />
      {quote ? <PriceBreakdown lines={quote.lines} totalCents={quote.totalCents} /> : <p className="form-error" role="status">Nenhuma regra cobre esse grupo: fala com a equipe.</p>}
    </div>
  );
}

// Every value of the composition price is edited here: the base price and its name, each extra adult, the children rules, babies and pet.
export function CompositionFields({ pricing, onChange }: CompositionFieldsProps): ReactNode {
  const composition = pricing.composition;
  function setComposition(next: Composition | undefined): void {
    const { composition: _removed, ...rest } = pricing;
    onChange(next ? { ...rest, composition: next } : rest);
  }
  if (!composition) return <Toggle label={TOGGLE_LABEL} isChecked={false} onChange={() => setComposition(DEFAULT_COMPOSITION)} />;
  const update = (changes: Partial<Composition>) => setComposition({ ...composition, ...changes });
  return (
    <div className="item-list">
      <Toggle label={TOGGLE_LABEL} isChecked onChange={() => setComposition(undefined)} />
      <p className="hint">O valor sai de quem vai. Isso substitui os perfis na estimativa; o limite de pessoas vem do pacote.</p>
      <div className="item-row rules-profile">
        <Field label="Nome do valor base" hint="Ex.: Casal">{(props) => <input {...props} maxLength={40} value={composition.baseLabel ?? ''} onChange={(event) => update({ baseLabel: event.target.value })} />}</Field>
        <OptionalNumberField label="Adultos incluídos" hint="Quantos adultos o valor base cobre" value={composition.baseAdults} onChange={(baseAdults) => update({ baseAdults: baseAdults ?? 1 })} />
        <Field label="Valor base">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={composition.baseCents} onChange={(baseCents) => update({ baseCents })} />}</Field>
      </div>
      {composition.extraAdults.map((step, index) => (
        <div className="item-row rules-profile" key={index}>
          <Field label={`${index + 1}º adulto extra`} hint={index === composition.extraAdults.length - 1 ? 'Os seguintes pagam este valor' : ''}>{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={step.cents} onChange={(cents) => update({ extraAdults: composition.extraAdults.map((item, position) => (position === index ? { cents } : item)) })} />}</Field>
          <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover ${index + 1}º adulto extra`} onClick={() => update({ extraAdults: composition.extraAdults.filter((_item, position) => position !== index) })}><Icon name="trash" />Remover</button>
        </div>
      ))}
      <button type="button" className="btn btn-secondary btn-small" onClick={() => update({ extraAdults: [...composition.extraAdults, { cents: composition.extraAdults.at(-1)?.cents ?? 0 }] })}><Icon name="plus" />Adicionar adulto extra</button>
      {composition.childRules.map((rule, index) => (
        <div className="item-row rules-profile" key={index}>
          <OptionalNumberField label="Com adultos" hint="Quantos adultos" value={rule.whenAdults} onChange={(whenAdults) => update({ childRules: composition.childRules.map((item, position) => (position === index ? { ...item, whenAdults: whenAdults ?? 1 } : item)) })} />
          <OptionalNumberField label="Até crianças" hint="Valor fixo até esse número" value={rule.upToChildren} onChange={(upToChildren) => update({ childRules: composition.childRules.map((item, position) => (position === index ? { ...item, upToChildren: upToChildren ?? 1 } : item)) })} />
          <Field label="Valor fixo das crianças">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={rule.flatCents} onChange={(flatCents) => update({ childRules: composition.childRules.map((item, position) => (position === index ? { ...item, flatCents } : item)) })} />}</Field>
          <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover regra de crianças ${index + 1}`} onClick={() => update({ childRules: composition.childRules.filter((_item, position) => position !== index) })}><Icon name="trash" />Remover</button>
        </div>
      ))}
      <button type="button" className="btn btn-secondary btn-small" onClick={() => update({ childRules: [...composition.childRules, { whenAdults: composition.baseAdults, upToChildren: 2, flatCents: 0 }] })}><Icon name="plus" />Adicionar valor fixo de crianças</button>
      <div className="item-row rules-profile">
        <Field label="Criança (demais casos)" hint="Cada criança">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={composition.childEachCents} onChange={(childEachCents) => update({ childEachCents })} />}</Field>
        <Field label="Bebê (0 a 2 anos)" hint="Zero = não paga">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={composition.babyCents} onChange={(babyCents) => update({ babyCents })} />}</Field>
        <Field label="Taxa pet" hint="Zero = não pergunta">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={composition.petCents} onChange={(petCents) => update({ petCents })} />}</Field>
      </div>
      <CompositionPreview composition={composition} />
    </div>
  );
}
