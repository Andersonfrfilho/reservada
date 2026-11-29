// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { MenuSections, OrderLineBody } from '../../api/types';
import { t } from '../../i18n/messages';
import { tNodes } from '../../i18n/tNodes';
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

// The highest minimum age among the chosen dishes (undefined = none restricted): the form then asks for the birth date.
export function chosenMinimumAge(params: { readonly draft: DishDraft; readonly menu: MenuSections }): number | undefined {
  const ages = params.menu.sections.flatMap((section) => section.items).filter((item) => (params.draft[item.id]?.quantity ?? 0) > 0).flatMap((item) => item.minimumAge ?? []);
  return ages.length === 0 ? undefined : Math.max(...ages);
}

function describeRule(dish: { readonly minimumAge?: number | null; readonly audience?: string }): string | undefined {
  const parts = [...(dish.minimumAge ? [t('booking.dishes.ageRule', { age: dish.minimumAge })] : []), ...(dish.audience === 'staying_guests' ? [t('booking.dishes.stayingOnly')] : [])];
  return parts.length === 0 ? undefined : parts.join(' · ');
}

export type DraftLine = { readonly id: string; readonly name: string; readonly quantity: number; readonly note: string; readonly subtotalCents: number };

export function listDraftLines(params: { readonly draft: DishDraft; readonly menu: MenuSections }): readonly DraftLine[] {
  const dishes = new Map(params.menu.sections.flatMap((section) => section.items.map((item) => [item.id, item] as const)));
  return Object.entries(params.draft).flatMap(([id, line]) => {
    const dish = dishes.get(id);
    return dish === undefined || line.quantity <= 0 ? [] : [{ id, name: dish.name, quantity: line.quantity, note: line.note.trim(), subtotalCents: dish.priceCents * line.quantity }];
  });
}

function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

type DishPickerProps = {
  readonly state: DishMenuState;
  readonly draft: DishDraft;
  readonly onChange: (draft: DishDraft) => void;
  readonly isGrid?: boolean;
  readonly sectionName?: string;
  readonly query?: string;
};

// Dishes of the day, each with a quantity stepper and a note once chosen. Paid at the establishment: nothing is charged here.
// isGrid shows photo cards in columns and leaves the total to the caller (a sticky footer).
export function DishPicker({ state, draft, onChange, isGrid = false, sectionName = '', query = '' }: DishPickerProps): ReactNode {
  if (state.status === 'idle') return <p className="dish-hint"><Icon name="clock" />{t('booking.dishes.idle')}</p>;
  if (state.status === 'loading') return <p className="dish-hint" role="status"><Icon name="clock" />{t('booking.dishes.loading')}</p>;
  if (state.status === 'error') return <p className="dish-hint" role="alert"><Icon name="x-circle" />{state.message}</p>;
  if (state.menu.sections.length === 0) return <p className="dish-hint"><Icon name="utensils" />{t('booking.dishes.none')}</p>;

  function setLine(id: string, change: Partial<{ quantity: number; note: string }>): void {
    const current = draft[id] ?? { quantity: 0, note: '' };
    onChange({ ...draft, [id]: { ...current, ...change } });
  }

  const total = sumDraft({ draft, menu: state.menu });
  const needle = normalizeSearch(query.trim());
  const visibleSections = state.menu.sections
    .filter((section) => sectionName === '' || section.name === sectionName)
    .map((section) => ({ ...section, items: section.items.filter((dish) => needle === '' || normalizeSearch(`${dish.name} ${dish.description}`).includes(needle)) }))
    .filter((section) => section.items.length > 0);
  if (visibleSections.length === 0) return <p className="dish-hint" role="status"><Icon name="utensils" />{t('booking.dishes.notFound')}</p>;
  return (
    <div className={isGrid ? 'dish-picker is-grid' : 'dish-picker'}>
      {visibleSections.map((section) => (
        <section key={section.name} className="dish-section" aria-label={section.name}>
          <h4>{section.name}</h4>
          <ul className={isGrid ? 'dish-list is-grid' : 'dish-list'}>
            {section.items.map((dish) => {
              const line = draft[dish.id] ?? { quantity: 0, note: '' };
              return (
                <li key={dish.id} className={line.quantity > 0 ? 'dish-row is-chosen' : 'dish-row'}>
                  {isGrid && <div className="dish-photo"><PhotoImage src={dish.photoUrl ?? undefined} alt="" fallbackIcon="utensils" loading="lazy" decoding="async" /></div>}
                  <span className="dish-info"><strong>{dish.name}</strong>{dish.description !== '' && <small>{dish.description}</small>}<em>{formatBrl(dish.priceCents)}</em>{describeRule(dish) !== undefined && <small className="dish-rule"><Icon name="lock" />{describeRule(dish)}</small>}</span>
                  <div className="stepper" role="group" aria-label={t('booking.dishes.quantityOf', { name: dish.name })}>
                    <button type="button" className="icon-button" aria-label={t('booking.dishes.less', { name: dish.name })} disabled={line.quantity <= 0} onClick={() => setLine(dish.id, { quantity: line.quantity - 1 })}><Icon name="minus" /></button>
                    <output className="stepper-count" aria-live="polite">{line.quantity}</output>
                    <button type="button" className="icon-button" aria-label={t('booking.dishes.more', { name: dish.name })} disabled={line.quantity >= MAXIMUM_DISH_QUANTITY} onClick={() => setLine(dish.id, { quantity: line.quantity + 1 })}><Icon name="plus" /></button>
                  </div>
                  {line.quantity > 0 && (
                    <input className="dish-note" aria-label={t('booking.dishes.noteLabel', { name: dish.name })} placeholder={t('booking.dishes.notePlaceholder')} maxLength={NOTE_LIMIT} value={line.note} onChange={(event) => setLine(dish.id, { note: event.target.value })} />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!isGrid && <p className="dish-total"><Icon name="receipt" /><span>{tNodes('booking.dishes.total', { total: <strong>{formatBrl(total)}</strong> })}</span></p>}
    </div>
  );
}
