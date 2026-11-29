// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { PackagePricing } from '@/api/packageRulesApi';
import { Field, Toggle } from '@/ui/Field';

import { MoneyInput } from './MoneyInput';

type ExtraPersonFieldsProps = { readonly pricing: PackagePricing; readonly onChange: (pricing: PackagePricing) => void };

const DEFAULT_EXTRA = { adultCents: 0, childCents: 0, basedOn: 'nearest-smaller' } as const;

// Optional price per person beyond the nearest smaller profile, for parties no profile covers (3 adults and 1 child, for example).
export function ExtraPersonFields({ pricing, onChange }: ExtraPersonFieldsProps): ReactNode {
  const extra = pricing.extraPerson;
  function setExtra(next: NonNullable<PackagePricing['extraPerson']> | undefined): void {
    const { extraPerson: _removed, ...rest } = pricing;
    onChange(next ? { ...rest, extraPerson: next } : rest);
  }
  return (
    <div className="item-list">
      <Toggle label="Cobrar por pessoa a mais quando nenhum perfil serve ao grupo" isChecked={extra !== undefined} onChange={(isOn) => setExtra(isOn ? DEFAULT_EXTRA : undefined)} />
      <p className="hint">{extra ? 'O valor é o do maior perfil que cabe no grupo mais o valor de cada pessoa que passa dele; o limite de pessoas vem do pacote.' : 'Sem isso, um grupo fora dos perfis fala com a equipe.'}</p>
      {extra ? (
        <div className="item-row rules-profile">
          <Field label="Adulto a mais">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={extra.adultCents} onChange={(adultCents) => setExtra({ ...extra, adultCents })} />}</Field>
          <Field label="Criança a mais">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={extra.childCents} onChange={(childCents) => setExtra({ ...extra, childCents })} />}</Field>
          <Field label="Bebê a mais" hint="Zero = o mesmo valor da criança">{(props) => <MoneyInput id={props.id} describedBy={props['aria-describedby']} cents={extra.babyCents ?? 0} onChange={(babyCents) => setExtra({ ...extra, babyCents: babyCents > 0 ? babyCents : undefined })} />}</Field>
        </div>
      ) : null}
    </div>
  );
}
