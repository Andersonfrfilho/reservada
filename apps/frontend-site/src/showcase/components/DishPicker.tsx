// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { MenuSections, OrderLineBody } from '../../api/types';
import { formatBrl } from '../buildOffers';
import type { DishMenuState } from '../hooks/useDishMenu';
import { Icon } from './Icon';
import { PhotoImage } from './PhotoImage';

export const MAXIMUM_DISH_QUANTITY = 50;
const NOTE_LIMIT = 200;

export type DishDraft = Readonly<Record<string, { readonly quantity: number; readonly note: string }>>;

export function toOrderLines(draft: DishDraft): OrderLineBody[] {
  return Object.entries(draft).filter(([, line]) => line.quantity > 0).map(([menuItemId, line]) => ({ menuItemId, quantity: line.quantity, note: line.note.trim() }));
}

export function sumDraft(params: { readonly draft: DishDraft; readonly menu: MenuSections }): number {
  const prices = new Map(params.menu.sections.flatMap((section) => section.items.map((item) => [item.id, item.priceCents] as const)));
  return Object.entries(params.draft).reduce((sum, [id, line]) => sum + (prices.get(id) ?? 0) * line.quantity, 0);
}

type DishPickerProps = { readonly state: DishMenuState; readonly draft: DishDraft; readonly onChange: (draft: DishDraft) => void; readonly isGrid?: boolean };

// Dishes of the day, each with a quantity stepper and a note once chosen. Paid at the establishment: nothing is charged here.
// isGrid shows photo cards in columns and leaves the total to the caller (a sticky footer).
export function DishPicker({ state, draft, onChange, isGrid = false }: DishPickerProps): ReactNode {
  if (state.status === 'idle') return <p className="dish-hint"><Icon name="clock" />Escolha o dia e o horário para ver os pratos servidos.</p>;
  if (state.status === 'loading') return <p className="dish-hint" role="status"><Icon name="clock" />Buscando os pratos…</p>;
  if (state.status === 'error') return <p className="dish-hint" role="alert"><Icon name="x-circle" />{state.message}</p>;
  if (state.menu.sections.length === 0) return <p className="dish-hint"><Icon name="utensils" />Nenhum prato é servido nesse dia e horário.</p>;

  function setLine(id: string, change: Partial<{ quantity: number; note: string }>): void {
    const current = draft[id] ?? { quantity: 0, note: '' };
    onChange({ ...draft, [id]: { ...current, ...change } });
  }

  const total = sumDraft({ draft, menu: state.menu });
  return (
    <div className={isGrid ? 'dish-picker is-grid' : 'dish-picker'}>
      {state.menu.sections.map((section) => (
        <section key={section.name} className="dish-section" aria-label={section.name}>
          <h4>{section.name}</h4>
          <ul className={isGrid ? 'dish-list is-grid' : 'dish-list'}>
            {section.items.map((dish) => {
              const line = draft[dish.id] ?? { quantity: 0, note: '' };
              return (
                <li key={dish.id} className={line.quantity > 0 ? 'dish-row is-chosen' : 'dish-row'}>
                  {isGrid && <div className="dish-photo"><PhotoImage src={dish.photoUrl ?? undefined} alt="" fallbackIcon="utensils" loading="lazy" decoding="async" /></div>}
                  <span className="dish-info"><strong>{dish.name}</strong>{dish.description !== '' && <small>{dish.description}</small>}<em>{formatBrl(dish.priceCents)}</em></span>
                  <div className="stepper" role="group" aria-label={`Quantidade de ${dish.name}`}>
                    <button type="button" className="icon-button" aria-label={`Menos ${dish.name}`} disabled={line.quantity <= 0} onClick={() => setLine(dish.id, { quantity: line.quantity - 1 })}><Icon name="minus" /></button>
                    <output className="stepper-count" aria-live="polite">{line.quantity}</output>
                    <button type="button" className="icon-button" aria-label={`Mais ${dish.name}`} disabled={line.quantity >= MAXIMUM_DISH_QUANTITY} onClick={() => setLine(dish.id, { quantity: line.quantity + 1 })}><Icon name="plus" /></button>
                  </div>
                  {line.quantity > 0 && (
                    <input className="dish-note" aria-label={`Observação para ${dish.name}`} placeholder="Observação (ex.: sem cebola)" maxLength={NOTE_LIMIT} value={line.note} onChange={(event) => setLine(dish.id, { note: event.target.value })} />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!isGrid && <p className="dish-total"><Icon name="receipt" /><span>Total dos pratos <strong>{formatBrl(total)}</strong> · pago no local</span></p>}
    </div>
  );
}
