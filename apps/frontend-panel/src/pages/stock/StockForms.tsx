// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState, type FormEvent, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useResource } from '@/hooks/useResource';
import { recipesApi } from '@/recipes/recipesApi';
import { Modal } from '@/ui/Modal';

import { formatStockQuantity, movementLabels, stockApi, stockBalance, type ManualKind, type StockData, type StockItem } from './stockApi';

const field = (form: FormData, name: string): string => String(form.get(name) ?? '');
const moveKinds: readonly ManualKind[] = ['entry', 'exit', 'loss', 'adjust_in', 'adjust_out', 'transfer'];

export function StockQuantity({ label, name, initial = 0, minimum = 0 }: { label: string; name: string; initial?: number; minimum?: number }): ReactNode {
  return <label className="field"><span>{label}</span><input name={name} type="number" inputMode="decimal" step="0.001" min={minimum} max="999999.999" required defaultValue={initial / 1_000} /></label>;
}

export function StockForm({ title, onClose, onSaved, action, children, submit = 'Salvar', disabled = false }: {
  title: string; onClose: () => void; onSaved: () => void; action: (values: FormData) => Promise<unknown>; children: ReactNode; submit?: string; disabled?: boolean;
}): ReactNode {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting.current || disabled) return;
    const values = new FormData(event.currentTarget);
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    try { await action(values); onSaved(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <Modal title={title} onClose={() => { if (!submitting.current) onClose(); }} isWide>
    <form className="stock-form" onSubmit={(event) => void save(event)}>
      {children}
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <button className="btn btn-primary" disabled={busy || disabled}>{busy ? 'Salvando…' : submit}</button>
    </form>
  </Modal>;
}

export function StockIngredientForm({ item, onClose, onSaved }: { item: StockItem; onClose: () => void; onSaved: () => void }): ReactNode {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(item.ingredientId ?? '');
  const query = useDebouncedValue(search.trim(), 250);
  const resource = useResource(() => recipesApi.listIngredients({ page: 1, pageSize: 100, search: query }), [query]);
  const options = resource.data?.data ?? [];
  const selectedIsListed = options.some((entry) => entry.id === selected);
  return <StockForm title={`Insumo da ficha · ${item.name}`} onClose={onClose} onSaved={onSaved} disabled={selected === (item.ingredientId ?? '')}
    action={() => stockApi.linkIngredient(item.id, selected || null)}>
    <p className="muted">Use um insumo de unidade compatível com {item.unit}. O saldo deste item no depósito será usado na baixa e na lista de compras.</p>
    <label className="field"><span>Buscar insumo</span><input type="search" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} /></label>
    <label className="field"><span>Insumo da ficha técnica</span><select value={selected} onChange={(event) => setSelected(event.target.value)}>
      <option value="">Sem vínculo com ficha técnica</option>
      {selected && !selectedIsListed ? <option value={selected}>Insumo selecionado</option> : null}
      {options.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} ({entry.unit})</option>)}
    </select></label>
    {resource.isLoading ? <p className="muted">Carregando insumos…</p> : null}
    {resource.error ? <p className="field-error" role="alert">{resource.error}</p> : null}
    {!resource.isLoading && !resource.error && !options.length ? <p className="muted">Nenhum insumo encontrado.</p> : null}
  </StockForm>;
}

export function StockItemForm({ item, onClose, onSaved }: { item?: StockItem; onClose: () => void; onSaved: () => void }): ReactNode {
  return <StockForm title={item ? `Estoque mínimo · ${item.name}` : 'Novo item'} onClose={onClose} onSaved={onSaved}
    action={(values) => item
      ? stockApi.updateMinimum(item.id, field(values, 'minimum'))
      : stockApi.add({ name: field(values, 'name'), unit: field(values, 'unit'), kind: field(values, 'kind') === 'reusable' ? 'reusable' : 'consumable', minimum: field(values, 'minimum') })}>
    {!item ? <>
      <label className="field"><span>Nome do item</span><input name="name" maxLength={120} required /></label>
      <label className="field"><span>Unidade de medida</span><input name="unit" maxLength={20} placeholder="un, kg, L…" required /></label>
      <label className="field"><span>Tipo</span><select name="kind"><option value="consumable">Consumo</option><option value="reusable">Reutilizável</option></select></label>
    </> : null}
    <StockQuantity name="minimum" label="Estoque mínimo no depósito" initial={item?.minimum ?? 0} />
  </StockForm>;
}

export function StockMovementForm({ data, onClose, onSaved }: { data: StockData; onClose: () => void; onSaved: () => void }): ReactNode {
  const [kind, setKind] = useState<ManualKind>('entry');
  const requestId = useRef(crypto.randomUUID());
  const incoming = kind === 'entry' || kind === 'adjust_in';
  const locations = <><option value="">Depósito</option>{data.resources.map((resource) => <option key={resource.id} value={resource.id}>{resource.name}</option>)}</>;
  return <StockForm title="Movimentar estoque" onClose={onClose} onSaved={onSaved} action={(values) => stockApi.move({
    itemId: field(values, 'itemId'), kind, quantity: field(values, 'quantity'), fromResourceId: field(values, 'from') || null,
    toResourceId: field(values, 'to') || null, note: field(values, 'note'), requestId: requestId.current,
  })}>
    <label className="field"><span>Item</span><select name="itemId" required>{data.items.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select></label>
    <label className="field"><span>Movimentação</span><select value={kind} onChange={(event) => setKind(event.target.value as ManualKind)}>{moveKinds.map((option) => <option key={option} value={option}>{movementLabels[option]}</option>)}</select></label>
    {!incoming ? <label className="field"><span>Origem</span><select name="from">{locations}</select></label> : null}
    {incoming || kind === 'transfer' ? <label className="field"><span>Destino</span><select name="to" defaultValue={kind === 'transfer' ? data.resources[0]?.id ?? '' : ''}>{locations}</select></label> : null}
    <StockQuantity name="quantity" label="Quantidade" initial={1_000} minimum={0.001} />
    <label className="field"><span>Observação</span><input name="note" maxLength={240} /></label>
  </StockForm>;
}

export function StockPlanForm({ data, resourceId, onClose, onSaved }: { data: StockData; resourceId: string; onClose: () => void; onSaved: () => void }): ReactNode {
  const plan = data.plans.find((entry) => entry.resourceId === resourceId);
  return <StockForm title="Lista padrão do chalé" onClose={onClose} onSaved={onSaved} action={(values) => stockApi.savePlan(resourceId,
    data.items.flatMap(({ id }) => {
      const quantity = field(values, id);
      return Number(quantity) > 0 ? [{ itemId: id, quantity }] : [];
    }))}>
    <p className="muted">Deixe em zero os itens que não fazem parte deste chalé.</p>
    <div className="stock-form-grid">{data.items.map((item) => <StockQuantity key={item.id} name={item.id}
      label={`${item.name} (${item.unit})`} initial={plan?.lines.find((line) => line.itemId === item.id)?.quantity ?? 0} />)}</div>
  </StockForm>;
}

export function PlanAvailability({ data, resourceId }: { data: StockData; resourceId: string }): ReactNode {
  const plan = data.plans.find((entry) => entry.resourceId === resourceId);
  if (!plan?.lines.length) return <p className="muted">Cadastre a lista padrão deste chalé para começar a conferência.</p>;
  return <ul className="stock-plan-list">{plan.lines.map((line) => {
    const item = data.items.find((entry) => entry.id === line.itemId);
    if (!item) return null;
    const current = stockBalance(data, item.id, resourceId);
    const need = Math.max(0, line.quantity - current);
    const separate = Math.min(need, stockBalance(data, item.id, null));
    const buy = need - separate;
    return <li key={item.id}><strong>{item.name}</strong> · padrão {formatStockQuantity(line.quantity)} {item.unit}
      {separate > 0 ? <span>Separar {formatStockQuantity(separate)} {item.unit}</span> : null}
      {buy > 0 ? <span className="stock-low">Comprar {formatStockQuantity(buy)} {item.unit}</span> : null}
      {current > 0 ? <span>Conferir {formatStockQuantity(current)} {item.unit} no chalé</span> : null}
    </li>;
  })}</ul>;
}
