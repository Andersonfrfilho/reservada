// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';
import '@/styles/stock.css';

import { PlanAvailability, StockIngredientForm, StockItemForm, StockMovementForm, StockPlanForm } from './stock/StockForms';
import { StockStayForm } from './stock/StockStayForm';
import { formatStockQuantity, movementLabels, resourceName, stockApi, stockBalance, type Stay, type StockData, type StockItem } from './stock/stockApi';

type Dialog = { type: 'item'; item?: StockItem } | { type: 'ingredient'; item: StockItem } | { type: 'movement' } | { type: 'plan'; resourceId: string } | { type: 'stay'; stay: Stay };

function civilDate(offset: number): string {
  const now = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function displayDay(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

function movementLocation(data: StockData, row: StockData['history'][number]): string {
  const from = resourceName(data, row.fromResourceId);
  const to = resourceName(data, row.toResourceId);
  if (row.kind === 'transfer') return `${from} → ${to}`;
  return row.kind === 'entry' || row.kind === 'adjust_in' ? to : from;
}

export function StockPage(): ReactNode {
  const { can } = useAuth();
  const canEdit = can('catalog:manage');
  const toast = useToast();
  const [range, setRange] = useState(() => ({ from: civilDate(-7), to: civilDate(30) }));
  const [tab, setTab] = useState<'stock' | 'chalets' | 'stays' | 'history'>('stock');
  const [location, setLocation] = useState('');
  const [chalet, setChalet] = useState('');
  const [detail, setDetail] = useState<Dialog>();
  const resource = useResource(() => stockApi.list(range.from, range.to), [range.from, range.to]);
  const data = resource.data;
  const selectedChalet = data?.resources.some((entry) => entry.id === chalet) ? chalet : data?.resources[0]?.id;
  const close = () => setDetail(undefined);
  function saved(): void { close(); resource.reload(); toast.success('Registro salvo.'); }

  return <>
    <PageHeader title="Estoque e chalés" actions={canEdit ? <div className="stock-actions">
      <button type="button" className="btn btn-secondary" onClick={() => setDetail({ type: 'item' })}>Novo item</button>
      <button type="button" className="btn btn-primary" disabled={!data?.items.length} onClick={() => setDetail({ type: 'movement' })}>Movimentar estoque</button>
    </div> : undefined} />
    <nav className="stock-actions stock-tabs" aria-label="Estoque e chalés">
      {([['stock', 'Saldos'], ['chalets', 'Lista por chalé'], ['stays', 'Conferência por estadia'], ['history', 'Histórico']] as const).map(([value, label]) =>
        <button key={value} type="button" aria-pressed={tab === value} className={`btn ${tab === value ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(value)}>{label}</button>)}
    </nav>
    {resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
    {resource.isLoading && !data ? <LoadingState /> : null}
    {data && tab === 'stock' ? <section className="card stock-section">
      <label className="field stock-select"><span>Local do estoque</span><select value={location} onChange={(event) => setLocation(event.target.value)}>
        <option value="">Depósito</option>{data.resources.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select></label>
      {data.items.length ? <div className="stock-table-wrap"><table className="stock-table">
        <thead><tr><th>Item</th><th>Tipo</th><th>Saldo</th>{!location ? <th>Mínimo no depósito</th> : null}</tr></thead>
        <tbody>{data.items.map((item) => {
          const balance = stockBalance(data, item.id, location || null);
          return <tr key={item.id}>
            <th scope="row">{item.name}{!location && item.kind === 'consumable' ? <div>
              {canEdit ? <button type="button" className="btn btn-secondary btn-small" onClick={() => setDetail({ type: 'ingredient', item })}>{item.ingredientId ? 'Editar vínculo com ficha' : 'Vincular insumo'}</button>
                : item.ingredientId ? <small className="muted">Vinculado a ficha técnica</small> : null}
            </div> : null}</th>
            <td>{item.kind === 'reusable' ? 'Reutilizável' : 'Consumo'}</td>
            <td>{formatStockQuantity(balance)} {item.unit}{!location && balance < item.minimum ? <small className="stock-low">Abaixo do mínimo</small> : null}</td>
            {!location ? <td>{formatStockQuantity(item.minimum)} {item.unit} {canEdit ? <button type="button" aria-label={`Editar mínimo de ${item.name}`} className="btn btn-secondary btn-small" onClick={() => setDetail({ type: 'item', item })}>Editar</button> : null}</td> : null}
          </tr>;
        })}</tbody>
      </table></div> : <p className="muted">Nenhum item cadastrado no estoque.</p>}
    </section> : null}
    {data && tab === 'chalets' ? <section className="card stock-section">
      {selectedChalet ? <>
        <div className="stock-actions">
          <label className="field stock-select"><span>Chalé</span><select value={selectedChalet} onChange={(event) => setChalet(event.target.value)}>
            {data.resources.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
          {canEdit ? <button type="button" className="btn btn-secondary" disabled={!data.items.length} onClick={() => setDetail({ type: 'plan', resourceId: selectedChalet })}>Editar lista padrão</button> : null}
        </div>
        <PlanAvailability data={data} resourceId={selectedChalet} />
      </> : <p className="muted">Cadastre os espaços reserváveis em Cardápio e pacotes → Unidades.</p>}
    </section> : null}
    {data && tab === 'stays' ? <section className="card stock-section">
      <form className="stock-actions" onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        setRange({ from: String(fields.get('from')), to: String(fields.get('to')) });
      }}>
        <label className="field"><span>De</span><input required type="date" name="from" defaultValue={range.from} /></label>
        <label className="field"><span>Até</span><input required type="date" name="to" defaultValue={range.to} /></label>
        <button type="submit" className="btn btn-secondary">Filtrar</button>
      </form>
      {data.stays.length ? <ul className="stock-stays">{data.stays.map((stay) => {
        const canPrepare = data.plans.some((plan) => plan.resourceId === stay.resourceId && plan.lines.length > 0);
        return <li key={`${stay.reservationId}:${stay.resourceId}`} className="stock-stay">
          <div><strong>{resourceName(data, stay.resourceId)} · {stay.guestName}</strong>
            <div className="muted">{stay.code} · {displayDay(stay.checkIn)}{stay.checkOut ? ` a ${displayDay(stay.checkOut)}` : ''}</div>
            {stay.check ? <StaySummary data={data} stay={stay} /> : null}
          </div>
          {stay.check?.checkedAt ? <span>Conferido</span> : canPrepare || stay.check
            ? <button type="button" className="btn btn-primary btn-small" onClick={() => setDetail({ type: 'stay', stay })}>{stay.check ? 'Conferir saída' : 'Preparar entrada'}</button>
            : <span className="muted">Sem lista padrão</span>}
        </li>;
      })}</ul> : <p className="muted">Nenhuma reserva confirmada vinculada a chalé neste período.</p>}
    </section> : null}
    {data && tab === 'history' ? <section className="card stock-section">
      <h2>Últimas movimentações</h2>
      {!data.history.length ? <p className="muted">Ainda não há movimentações.</p> : <div className="stock-table-wrap"><table className="stock-table">
        <thead><tr><th>Quando</th><th>Item</th><th>Movimentação</th><th>Local</th><th>Quantidade</th></tr></thead>
        <tbody>{data.history.map((row) => {
          const item = data.items.find((entry) => entry.id === row.itemId);
          return <tr key={row.id}><td>{formatDateTime(row.createdAt)}</td><th scope="row">{item?.name}</th>
            <td>{movementLabels[row.kind]}{row.note ? <small>{row.note}</small> : null}</td>
            <td>{movementLocation(data, row)}</td><td>{formatStockQuantity(row.quantity)} {item?.unit}</td></tr>;
        })}</tbody>
      </table></div>}
    </section> : null}
    {data && detail?.type === 'item' ? <StockItemForm {...(detail.item ? { item: detail.item } : {})} onClose={close} onSaved={saved} /> : null}
    {data && detail?.type === 'ingredient' ? <StockIngredientForm item={detail.item} onClose={close} onSaved={saved} /> : null}
    {data && detail?.type === 'movement' ? <StockMovementForm data={data} onClose={close} onSaved={saved} /> : null}
    {data && detail?.type === 'plan' ? <StockPlanForm data={data} resourceId={detail.resourceId} onClose={close} onSaved={saved} /> : null}
    {data && detail?.type === 'stay' ? <StockStayForm data={data} stay={detail.stay} onClose={close} onSaved={saved} /> : null}
  </>;
}

function StaySummary({ data, stay }: { data: StockData; stay: Stay }): ReactNode {
  const check = stay.check;
  if (!check) return null;
  return <details className="stock-stay-details"><summary>Itens da conferência</summary>
    <ul>{check.supplied.map((line) => {
      const item = data.items.find((entry) => entry.id === line.itemId);
      const out = check.returned?.find((entry) => entry.itemId === line.itemId);
      const show = (amount: number) => `${formatStockQuantity(amount)} ${item?.unit ?? ''}`;
      const consumed = out ? line.quantity - out.remaining - out.missing - out.damaged : 0;
      return <li key={line.itemId}>{item?.name} · entregue {show(line.quantity)}{out ? ` · sobrou ${show(out.remaining)}` : ''}
        {consumed ? ` · consumo ${show(consumed)}` : ''}{out?.missing ? ` · falta ${show(out.missing)}` : ''}{out?.damaged ? ` · avaria ${show(out.damaged)}` : ''}</li>;
    })}</ul>
  </details>;
}
