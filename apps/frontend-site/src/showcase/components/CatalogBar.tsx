// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { ALL_TYPES, SORTS, type CatalogFilters } from '../hooks/useCatalogFilters';
import { useScrollLock } from '../hooks/useScrollLock';
import { CATALOG_TYPES } from '../offer.types';
import { Icon } from './Icon';
import { SortMenu } from './SortMenu';

const SEARCH_DELAY_MS = 200;
const ALL_PILL = { id: ALL_TYPES, icon: 'sparkles' };

type CatalogBarProps = { readonly filters: CatalogFilters; readonly countFor: (typeId: string) => number };

// produtos.html filter bar: type pills with counts, search and sort; on phones it opens as a bottom sheet.
export function CatalogBar({ filters, countFor }: CatalogBarProps): ReactNode {
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [search, setSearch] = useState(filters.query);
  const { query, update } = filters;
  useScrollLock(isSheetOpen);

  useEffect(() => {
    setSearch(query);
  }, [query]);

  useEffect(() => {
    if (search.trim() === query) return undefined;
    const timer = window.setTimeout(() => update({ query: search.trim(), page: 1 }), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search, query, update]);

  const filterPills = [{ ...ALL_PILL, label: t('showcase.catalog.all') }, ...CATALOG_TYPES];
  const chips = [
    ...(filters.type === ALL_TYPES ? [] : [{ key: 'type', label: CATALOG_TYPES.find((entry) => entry.id === filters.type)?.label ?? '' }]),
    ...(filters.query === '' ? [] : [{ key: 'query', label: t('showcase.catalog.queryChip', { query: filters.query }) }]),
  ];

  function clearChip(key: string): void {
    if (key === 'query') setSearch('');
    update(key === 'type' ? { type: ALL_TYPES, page: 1 } : { query: '', page: 1 });
  }

  return (
    <div className="catalog-bar">
      <button type="button" className="btn btn-ghost filters-toggle" aria-controls="catalogTools" aria-expanded={isSheetOpen} onClick={() => setIsSheetOpen(true)}>
        <Icon name="search" /><span>{chips.length > 0 ? t('showcase.catalog.filtersWithCount', { count: chips.length }) : t('showcase.catalog.filters')}</span>
      </button>
      <div className={isSheetOpen ? 'catalog-tools is-open' : 'catalog-tools'} id="catalogTools" role="group" aria-label={t('showcase.catalog.filters')}>
        <header className="sheet-head"><strong>{t('showcase.catalog.filters')}</strong><button type="button" className="icon-button" aria-label={t('showcase.catalog.closeFilters')} onClick={() => setIsSheetOpen(false)}><Icon name="x" /></button></header>
        <div className="catalog-filters" role="group" aria-label={t('showcase.catalog.filterByType')}>
          {filterPills.map((pill) => (
            <button key={pill.id} type="button" className="filter-pill" aria-pressed={filters.type === pill.id} onClick={() => update({ type: pill.id, page: 1 })}>
              <Icon name={pill.icon} /><span>{pill.label}</span><span className="filter-count">{countFor(pill.id)}</span>
            </button>
          ))}
        </div>
        <div className="catalog-controls">
          <label className="catalog-search">
            <Icon name="search" /><span className="visually-hidden">{t('showcase.catalog.search')}</span>
            <input type="search" placeholder={t('showcase.catalog.searchPlaceholder')} autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <SortMenu label={t('showcase.catalog.sort')} options={SORTS} value={filters.sort} onChange={(sort) => update({ sort, page: 1 })} />
        </div>
        <button type="button" className="btn btn-primary sheet-apply" onClick={() => setIsSheetOpen(false)}>{t('showcase.catalog.applyFilters')}</button>
      </div>
      <div className="active-chips" aria-label={t('showcase.catalog.activeFilters')}>
        {chips.map((chip) => (
          <button key={chip.key} type="button" className="active-chip" aria-label={t('showcase.catalog.removeFilter', { label: chip.label })} onClick={() => clearChip(chip.key)}>
            <span>{chip.label}</span><Icon name="x" />
          </button>
        ))}
      </div>
    </div>
  );
}
