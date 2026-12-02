// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { BookableUnit, RulesPackage } from '@/api/packageRulesApi';
import { Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { MultiSelectMenu } from '@/ui/MultiSelectMenu';

import { sharingPackages } from './rulesSummary';

type UnitsSectionProps = {
  readonly item: RulesPackage;
  readonly packages: readonly RulesPackage[];
  readonly units: readonly BookableUnit[];
  readonly resourceIds: readonly string[];
  readonly holdsCheckoutDay: boolean;
  readonly onChange: (change: { readonly resourceIds: readonly string[]; readonly holdsCheckoutDay: boolean }) => void;
};

export function UnitsSection({ item, packages, units, resourceIds, holdsCheckoutDay, onChange }: UnitsSectionProps): ReactNode {
  const sharing = sharingPackages({ item, resourceIds, packages });
  return (
    <section className="card rules-card" aria-labelledby="rules-units-title">
      <h2 id="rules-units-title">Unidades que o pacote ocupa</h2>
      <p className="hint">Reserva confirmada deste pacote segura estas unidades nos dias dela. Outro pacote que usa a mesma unidade fica indisponível nesses dias.</p>
      {units.length === 0 ? (
        <p className="hint"><Link to="/cardapio/unidades">Cadastre as unidades</Link> (casa, salão, cada chalé) para ligar os pacotes.</p>
      ) : (
        <div className="field">
          <span className="field-label" id="rules-units-label">Unidades</span>
          <MultiSelectMenu id="rules-units" label="Unidades" options={units.map((unit) => ({ id: unit.id, label: unit.name }))} values={[...resourceIds]}
            onChange={(values) => onChange({ resourceIds: values, holdsCheckoutDay })} />
          <small>Sem unidade marcada, o pacote só bloqueia ele mesmo.</small>
        </div>
      )}
      {item.category === 'lodging' && resourceIds.length > 0 ? (
        <Toggle label="A saída também ocupa o dia (saída no fim da tarde)" isChecked={holdsCheckoutDay} onChange={(isChecked) => onChange({ resourceIds, holdsCheckoutDay: isChecked })} />
      ) : null}
      <p className="rules-sharing" role="status">
        <Icon name="calendar" />
        {sharing.length === 0 ? 'Não bloqueia nenhum outro pacote.' : `Bloqueia também: ${sharing.map((other) => other.name).join(', ')}.`}
      </p>
    </section>
  );
}
