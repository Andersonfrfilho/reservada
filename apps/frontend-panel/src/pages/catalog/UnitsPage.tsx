// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { errorMessage } from '@/api/http';
import { createUnit, loadPackageRules, removeUnit, renameUnit, type BookableUnit } from '@/api/packageRulesApi';
import { useResource } from '@/hooks/useResource';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { CatalogTabs } from './CatalogTabs';

type UnitRowProps = { readonly unit: BookableUnit; readonly packageNames: readonly string[]; readonly onChanged: () => void };

function UnitRow({ unit, packageNames, onChanged }: UnitRowProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState(unit.name);
  const [isBusy, setIsBusy] = useState(false);

  async function run(action: () => Promise<void>, success: string): Promise<void> {
    setIsBusy(true);
    try {
      await action();
      toast.success(success);
      onChanged();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRemove(): Promise<void> {
    const isConfirmed = await confirm({
      title: `Remover ${unit.name}?`, confirmLabel: 'Remover', isDestructive: true,
      message: packageNames.length > 0 ? `Os pacotes ${packageNames.join(', ')} deixam de ocupar esta unidade.` : 'Nenhum pacote usa esta unidade.',
    });
    if (isConfirmed) await run(() => removeUnit(unit.id), 'Unidade removida.');
  }

  return (
    <li className="item-row units-row">
      <Field label="Nome">{(props) => <input {...props} maxLength={160} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
      <div className="units-packages">
        <span className="field-label">Pacotes que ocupam</span>
        <span>{packageNames.length === 0 ? 'Nenhum ainda' : packageNames.join(', ')}</span>
      </div>
      <div className="units-actions">
        <button type="button" className="btn btn-secondary btn-small" disabled={isBusy || name.trim() === '' || name.trim() === unit.name} onClick={() => void run(() => renameUnit({ unitId: unit.id, name: name.trim() }), 'Unidade renomeada.')}><Icon name="check" />Salvar</button>
        <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => void handleRemove()}><Icon name="trash" />Remover</button>
      </div>
    </li>
  );
}

// Bookable units (a house, the hall, each chalet): the packages say which ones they occupy, so two packages that share a
// unit block each other on the same days.
export function UnitsPage(): ReactNode {
  const toast = useToast();
  const resource = useResource(loadPackageRules, []);
  const [newName, setNewName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const data = resource.data;

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (newName.trim() === '') return;
    setIsCreating(true);
    try {
      await createUnit(newName.trim());
      setNewName('');
      toast.success('Unidade criada.');
      resource.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <>
      <PageHeader title="Cardápio e pacotes" subtitle="Os espaços que se reservam. Pacotes que usam a mesma unidade se bloqueiam." />
      <CatalogTabs />
      {resource.isLoading && !data ? <LoadingState /> : null}
      {resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {data ? (
        <section className="card units-card" aria-labelledby="units-title">
          <h2 id="units-title">Unidades <span className="chip chip-teal">{data.resources.length}</span></h2>
          <form className="units-new" onSubmit={(event) => void handleCreate(event)}>
            <Field label="Nova unidade" hint="Ex.: Casa, Salão de eventos, Chalé 1">{(props) => <input {...props} maxLength={160} value={newName} onChange={(event) => setNewName(event.target.value)} />}</Field>
            <button type="submit" className="btn btn-primary" disabled={isCreating || newName.trim() === ''}><Icon name="plus" />Adicionar</button>
          </form>
          <ul className="item-list units-list">
            {data.resources.map((unit) => (
              <UnitRow key={`${unit.id}-${unit.name}`} unit={unit} onChanged={resource.reload}
                packageNames={data.packages.filter((item) => item.resourceIds.includes(unit.id)).map((item) => item.name)} />
            ))}
          </ul>
          <p className="hint">Para dizer quais unidades cada pacote ocupa, abra <Link to="/cardapio/regras">Regras dos pacotes</Link>.</p>
        </section>
      ) : null}
    </>
  );
}
