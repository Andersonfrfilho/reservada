// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { DishMenuState } from '../hooks/useDishMenu';
import { t } from '../../i18n/messages';
import { formatBrl } from '../buildOffers';
import { DishPicker, type DishDraft, type DraftLine } from './DishPicker';
import { Icon } from './Icon';
import { OrderSummary } from './OrderSummary';

export type DishFilter = { readonly query: string; readonly sectionName: string };

type TableBookingDishStepProps = {
  readonly menu: DishMenuState;
  readonly draft: DishDraft;
  readonly lines: readonly DraftLine[];
  readonly totalCents: number;
  readonly filter: DishFilter;
  readonly isSummaryOpen: boolean;
  readonly onFilterChange: (filter: DishFilter) => void;
  readonly onDraftChange: (draft: DishDraft) => void;
  readonly onSummaryToggle: () => void;
};

// Step 2 (optional): search and categories on top, photo grid, and the running order (sidebar on desktop, collapsible bar on phones).
export function TableBookingDishStep({ menu, draft, lines, totalCents, filter, isSummaryOpen, onFilterChange, onDraftChange, onSummaryToggle }: TableBookingDishStepProps): ReactNode {
  const sectionNames = menu.status === 'ready' ? menu.menu.sections.map((section) => section.name) : [];
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  function handleRemove(id: string): void {
    onDraftChange({ ...draft, [id]: { quantity: 0, note: '' } });
  }

  return (
    <div className="dish-step">
      <div className="dish-step-main">
        <div className="dish-toolbar">
          <div className="form-field dish-search">
            <label htmlFor="dishSearch"><Icon name="search" />{t('table.dishes.search')}</label>
            <input id="dishSearch" type="text" autoComplete="off" placeholder={t('table.dishes.searchPlaceholder')} value={filter.query} onChange={(event) => onFilterChange({ ...filter, query: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
          </div>
          {sectionNames.length > 1 && (
            <div className="day-chips" role="group" aria-label={t('table.dishes.categories')}>
              {['', ...sectionNames].map((name) => (
                <button key={name} type="button" className="filter-pill" aria-pressed={filter.sectionName === name} onClick={() => onFilterChange({ ...filter, sectionName: name })}>{name === '' ? t('table.dishes.all') : name}</button>
              ))}
            </div>
          )}
        </div>
        <DishPicker state={menu} draft={draft} onChange={onDraftChange} isGrid sectionName={filter.sectionName} query={filter.query} />
      </div>
      <aside className="dish-summary" aria-label={t('table.dishes.yourOrder')}>
        <h4><Icon name="receipt" />{t('table.dishes.yourOrder')}</h4>
        <OrderSummary lines={lines} totalCents={totalCents} onRemove={handleRemove} />
      </aside>
      <div className="dish-summary-bar">
        {isSummaryOpen && <div id="dishSummaryPanel" className="dish-summary-panel"><OrderSummary lines={lines} totalCents={totalCents} onRemove={handleRemove} /></div>}
        <button type="button" className="dish-summary-toggle" aria-expanded={isSummaryOpen} aria-controls="dishSummaryPanel" onClick={onSummaryToggle}>
          <Icon name="receipt" />
          <span>{t('table.dishes.yourOrder')} · {t('table.dishes.itemCount', { count: itemCount })} · <strong>{formatBrl(totalCents)}</strong></span>
          {isSummaryOpen ? <Icon name="chevron-down" className="is-open" /> : <Icon name="chevron-down" />}
        </button>
      </div>
    </div>
  );
}
