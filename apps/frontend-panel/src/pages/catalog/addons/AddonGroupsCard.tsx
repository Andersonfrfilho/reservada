// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { createAddonGroup, deleteAddonGroup, listAddonGroups, updateAddonGroup, type AddonGroup } from '@/api/addonsApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import '@/styles/addons.css';

type AddonGroupsCardProps = { onChanged: () => void };

// The groups are the company's own data (no fixed list): create, rename, reorder and delete the empty ones.
export function AddonGroupsCard({ onChanged }: AddonGroupsCardProps): ReactNode {
  const toast = useToast();
  const resource = useResource(listAddonGroups, []);
  const [newName, setNewName] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  const groups = resource.data ?? [];

  async function run(action: () => Promise<AddonGroup[]>, successText: string): Promise<void> {
    try {
      resource.setData(await action());
      toast.success(successText);
      onChanged();
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

  // Positions are renumbered 0..n so that a swap always changes both neighbours.
  async function handleMove(index: number, direction: -1 | 1): Promise<void> {
    const other = groups[index + direction];
    const current = groups[index];
    if (!other || !current) return;
    await run(async () => {
      await updateAddonGroup(current.id, { position: index + direction });
      return updateAddonGroup(other.id, { position: index });
    }, 'Ordem dos grupos salva.');
  }

  return (
    <section className="card">
      <h2>Grupos</h2>
      <p className="muted">Os opcionais ficam em grupos que a empresa define (por exemplo, Comemorações, Experiências, Gastronomia). A ordem daqui é a do site e do robô.</p>
      <ul className="addon-list-plain">
        {groups.map((group, index) => (
          <li className="addon-row" key={group.id}>
            <div className="item-wide">
              <Field label={`Grupo ${index + 1} (${group.addonCount} ${group.addonCount === 1 ? 'opcional' : 'opcionais'})`}>
                {(props) => <input {...props} maxLength={80} value={names[group.id] ?? group.name} onChange={(event) => setNames({ ...names, [group.id]: event.target.value })} />}
              </Field>
            </div>
            <button type="button" className="btn btn-secondary btn-small" disabled={(names[group.id] ?? group.name).trim() === '' || (names[group.id] ?? group.name) === group.name}
              onClick={() => void run(() => updateAddonGroup(group.id, { name: (names[group.id] ?? group.name).trim() }), 'Grupo renomeado.')}>Renomear</button>
            <button type="button" className="btn btn-secondary btn-small" aria-label={`Subir ${group.name}`} disabled={index === 0} onClick={() => void handleMove(index, -1)}><Icon name="up" /></button>
            <button type="button" className="btn btn-secondary btn-small" aria-label={`Descer ${group.name}`} disabled={index === groups.length - 1} onClick={() => void handleMove(index, 1)}><Icon name="down" /></button>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Apagar ${group.name}`} disabled={group.addonCount > 0} title={group.addonCount > 0 ? 'Mova ou remova os opcionais do grupo antes de apagar' : undefined}
              onClick={() => void run(() => deleteAddonGroup(group.id), 'Grupo apagado.')}><Icon name="trash" /></button>
          </li>
        ))}
      </ul>
      <div className="form-grid">
        <Field label="Novo grupo">{(props) => <input {...props} maxLength={80} value={newName} placeholder="Ex.: Experiências" onChange={(event) => setNewName(event.target.value)} />}</Field>
      </div>
      <button type="button" className="btn btn-secondary btn-small" disabled={newName.trim() === ''} onClick={() => void run(async () => { const next = await createAddonGroup(newName.trim()); setNewName(''); return next; }, 'Grupo criado.')}><Icon name="plus" />Criar grupo</button>
    </section>
  );
}
