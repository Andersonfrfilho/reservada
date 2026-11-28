// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { listAddonGroups, listAddonRules, type AddonView } from '@/api/addonsApi';
import { useResource } from '@/hooks/useResource';
import { describeAddonPrice, groupAddons } from '@/lib/addons';
import { OCCASION_LABEL } from '@/lib/welcome';
import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import { SelectMenu } from '@/ui/SelectMenu';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

import { AddonGroupsCard } from './addons/AddonGroupsCard';
import '@/styles/addons.css';

import { AddonDialog } from './addons/AddonDialog';
import { CatalogTabs } from './CatalogTabs';

const ALL_GROUPS = '';

function describeRules(addon: AddonView): string {
  const { rules } = addon;
  const where = rules.categories.map((category) => (category === 'lodging' ? 'hospedagem' : 'eventos')).join(' e ');
  const occasions = rules.occasionKinds.length === 0 ? 'qualquer reserva' : rules.occasionKinds.map((kind) => OCCASION_LABEL[kind]).join(', ');
  const packages = rules.packageIds.length === 0 ? '' : ` · ${rules.packageIds.length} pacote(s)`;
  const notice = rules.minimumNoticeDays === null ? '' : ` · ${rules.minimumNoticeDays} dia(s) de antecedência`;
  return `${where}${packages} · ${occasions}${notice}`;
}

// "Opcionais": extras sold with a stay (comemoração, passeios, café especial), grouped the way the company named the groups.
// Name, price, photo and group are products of the "Opcionais" catalog (Cardápio e pacotes); here live the rules of each one.
export function AddonsPage(): ReactNode {
  const resource = useResource(listAddonRules, []);
  const [group, setGroup] = useState(ALL_GROUPS);
  const groupsResource = useResource(listAddonGroups, []);
  const [editing, setEditing] = useState<AddonView | undefined>(undefined);
  const [isCreating, setIsCreating] = useState(false);
  const addons = resource.data ?? [];
  const groups = groupAddons(addons).filter((entry) => group === ALL_GROUPS || entry.groupName === group);
  const groupOptions = [{ id: ALL_GROUPS, label: 'Todos os grupos' }, ...groupAddons(addons).map((entry) => ({ id: entry.groupName, label: entry.groupName }))];
  return (
    <>
      <PageHeader title="Cardápio e pacotes" subtitle="Opcionais vendidos junto da reserva: pacote de comemoração, passeios, café especial…" />
      <CatalogTabs />
      <p className="hint">Nome, grupo, valor e regras ficam aqui; a foto do opcional é enviada em <Link to="/cardapio">Cardápio e pacotes</Link> (catálogo Opcionais). Sem valor fixo, aparece "Valor sob consulta".</p>
      <AddonGroupsCard onChanged={() => { resource.reload(); groupsResource.reload(); }} />
      <div className="action-row addon-new"><button type="button" className="btn btn-primary" onClick={() => setIsCreating(true)}><Icon name="plus" />Novo opcional</button></div>
      {resource.isLoading && !resource.data ? <LoadingState /> : null}
      {resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {resource.data && addons.length === 0 ? <EmptyState title="Nenhum opcional ainda" hint="Crie o primeiro em Cardápio e pacotes, numa seção do catálogo Opcionais." /> : null}
      {addons.length > 0 ? (
        <>
          <div className="field filter-field"><label htmlFor="addon-group">Grupo</label><SelectMenu id="addon-group" label="Grupo" value={group} options={groupOptions} onChange={setGroup} /></div>
          {groups.map((entry) => (
            <section className="card" key={entry.groupName}>
              <h2>Opcionais · {entry.groupName}</h2>
              <ul className="addon-list">
                {entry.addons.map((addon) => (
                  <li key={addon.id}>
                    <div className="item-wide">
                      <strong>{addon.name}</strong> {addon.isPaused ? <Chip tone="gray">Pausado</Chip> : null}
                      <small className="muted"> {describeAddonPrice(addon)}</small>
                      <small className="muted">{describeRules(addon)}</small>
                    </div>
                    <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing(addon)}>Editar</button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : null}
      {editing || isCreating ? <AddonDialog key={editing?.id ?? 'new'} addon={editing} groups={groupsResource.data ?? []} onClose={() => { setEditing(undefined); setIsCreating(false); }} onSaved={() => { setEditing(undefined); setIsCreating(false); resource.reload(); groupsResource.reload(); }} /> : null}
    </>
  );
}
