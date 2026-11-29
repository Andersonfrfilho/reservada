// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { PackagePricing, PricingMode, RulesPackage } from '@/api/packageRulesApi';
import { formatCents } from '@/lib/format';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';

import { MoneyInput } from './MoneyInput';
import { defaultMatch, ProfileMatchFields } from './ProfileMatchFields';
import { ExtraPersonFields } from './ExtraPersonFields';
import { WeekdayToggles } from './WeekdayToggles';

const MAXIMUM_BANDS = 7;
const MAXIMUM_PROFILES = 8;
const MODES: readonly { readonly id: PricingMode; readonly label: string; readonly hint: string }[] = [
  { id: 'fixed', label: 'Preço único', hint: 'O valor do cardápio vale sempre.' },
  { id: 'weekday', label: 'Por dia da semana', hint: 'Cada dia (ou noite) cobra o valor da sua faixa.' },
  { id: 'profile', label: 'Por perfil', hint: 'Cada perfil (casal, com pet…) tem o seu valor.' },
];

type PricingSectionProps = { readonly item: RulesPackage; readonly pricing: PackagePricing; readonly onChange: (pricing: PackagePricing) => void };

// Stable key from the label, unique in the list ("Casal com pet" → "casal-com-pet").
function profileKeyOf(label: string, taken: readonly string[]): string {
  const base = label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'perfil';
  let key = base;
  for (let suffix = 2; taken.includes(key); suffix += 1) key = `${base}-${suffix}`;
  return key;
}

export function PricingSection({ item, pricing, onChange }: PricingSectionProps): ReactNode {
  const perDay = item.category === 'lodging' ? 'a diária' : 'por dia';
  const isAutomatic = pricing.mode === 'profile' && pricing.profiles.length > 0 && pricing.profiles.every((profile) => profile.match !== undefined);
  const current = MODES.find((mode) => mode.id === pricing.mode) ?? MODES[0];
  return (
    <section className="card rules-card" aria-labelledby="rules-pricing-title">
      <h2 id="rules-pricing-title">Preço</h2>
      <div className="segmented" role="radiogroup" aria-label="Como o preço é calculado">
        {MODES.map((mode) => (
          <button key={mode.id} type="button" role="radio" aria-checked={pricing.mode === mode.id} className="segmented-option" onClick={() => onChange({ ...pricing, mode: mode.id })}>{mode.label}</button>
        ))}
      </div>
      <p className="hint">{current?.hint} {pricing.mode === 'fixed' ? `Hoje: ${item.priceCents === null ? 'sob consulta' : formatCents(item.priceCents)} (muda em Cardápio e pacotes).` : ''}</p>
      {pricing.mode === 'weekday' ? (
        <div className="item-list">
          {pricing.weekdayPrices.map((band, index) => (
            <div className="item-row rules-band" key={index}>
              <div className="field"><span className="field-label">Dias</span><WeekdayToggles label={`Dias da faixa ${index + 1}`} values={band.weekdays} onChange={(weekdays) => onChange({ ...pricing, weekdayPrices: pricing.weekdayPrices.map((entry, position) => (position === index ? { ...entry, weekdays } : entry)) })} /></div>
              <Field label={`Valor (${perDay})`}>{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={band.priceCents} onChange={(priceCents) => onChange({ ...pricing, weekdayPrices: pricing.weekdayPrices.map((entry, position) => (position === index ? { ...entry, priceCents } : entry)) })} />}</Field>
              <Field label="Nome da faixa" hint="Opcional, ex.: Segunda a quinta">{(props) => <input {...props} maxLength={60} value={band.label} onChange={(event) => onChange({ ...pricing, weekdayPrices: pricing.weekdayPrices.map((entry, position) => (position === index ? { ...entry, label: event.target.value } : entry)) })} />}</Field>
              <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover faixa ${index + 1}`} onClick={() => onChange({ ...pricing, weekdayPrices: pricing.weekdayPrices.filter((_entry, position) => position !== index) })}><Icon name="trash" />Remover</button>
            </div>
          ))}
          {pricing.weekdayPrices.length < MAXIMUM_BANDS ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...pricing, weekdayPrices: [...pricing.weekdayPrices, { weekdays: [], priceCents: 0, label: '' }] })}><Icon name="plus" />Adicionar faixa</button> : null}
        </div>
      ) : null}
      {pricing.mode === 'profile' ? (
        <div className="item-list">
          <Toggle label="Escolher o perfil pelo número de adultos e crianças" isChecked={isAutomatic} onChange={(isOn) => onChange({ ...pricing, profiles: pricing.profiles.map((entry) => ({ ...entry, match: isOn ? entry.match ?? defaultMatch() : undefined })) })} />
          <p className="hint">{isAutomatic ? 'O perfil sai da composição do grupo (e de levar pet); quem não se encaixa em nenhum fala com a equipe.' : 'O cliente escolhe o perfil na hora de reservar.'}</p>
          {pricing.profiles.map((profile, index) => (
            <div className="item-row rules-profile" key={profile.key}>
              <Field label="Perfil">{(props) => <input {...props} maxLength={60} value={profile.label} onChange={(event) => onChange({ ...pricing, profiles: pricing.profiles.map((entry, position) => (position === index ? { ...entry, label: event.target.value } : entry)) })} />}</Field>
              <Field label="Valor da estadia">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={profile.priceCents} onChange={(priceCents) => onChange({ ...pricing, profiles: pricing.profiles.map((entry, position) => (position === index ? { ...entry, priceCents } : entry)) })} />}</Field>
              {isAutomatic ? <div className="item-wide"><ProfileMatchFields profile={profile} onChange={(changed) => onChange({ ...pricing, profiles: pricing.profiles.map((entry, position) => (position === index ? changed : entry)) })} /></div> : null}
              <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover perfil ${profile.label}`} onClick={() => onChange({ ...pricing, profiles: pricing.profiles.filter((_entry, position) => position !== index) })}><Icon name="trash" />Remover</button>
            </div>
          ))}
          {isAutomatic ? <ExtraPersonFields pricing={pricing} onChange={onChange} /> : null}
          {pricing.profiles.length < MAXIMUM_PROFILES ? (
            <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...pricing, profiles: [...pricing.profiles, { key: profileKeyOf(`perfil ${pricing.profiles.length + 1}`, pricing.profiles.map((entry) => entry.key)), label: `Perfil ${pricing.profiles.length + 1}`, priceCents: 0, ...(isAutomatic ? { match: defaultMatch() } : {}) }] })}><Icon name="plus" />Adicionar perfil</button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
