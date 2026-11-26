// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { ALL_TYPES, SORTS, type CatalogFilters } from '../hooks/useCatalogFilters';
import { useScrollLock } from '../hooks/useScrollLock';
import { CATALOG_TYPES } from '../offer.types';
import { Icon } from './Icon';
import { SortMenu } from './SortMenu';

const SEARCH_DELAY_MS = 200;
const FILTER_PILLS = [{ id: ALL_TYPES, label: 'Todos', icon: 'sparkles' }, ...CATALOG_TYPES];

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

  const chips = [
    ...(filters.type === ALL_TYPES ? [] : [{ key: 'type', label: CATALOG_TYPES.find((entry) => entry.id === filters.type)?.label ?? '' }]),
    ...(filters.query === '' ? [] : [{ key: 'query', label: `“${filters.query}”` }]),
  ];

  function clearChip(key: string): void {
    if (key === 'query') setSearch('');
    update(key === 'type' ? { type: ALL_TYPES, page: 1 } : { query: '', page: 1 });
  }

  return (
    <div className="catalog-bar">
      <button type="button" className="btn btn-ghost filters-toggle" aria-controls="catalogTools" aria-expanded={isSheetOpen} onClick={() => setIsSheetOpen(true)}>
        <Icon name="search" /><span>Filtros {chips.length > 0 ? `(${chips.length})` : ''}</span>
      </button>
      <div className={isSheetOpen ? 'catalog-tools is-open' : 'catalog-tools'} id="catalogTools" role="group" aria-label="Filtros">
        <header className="sheet-head"><strong>Filtros</strong><button type="button" className="icon-button" aria-label="Fechar filtros" onClick={() => setIsSheetOpen(false)}><Icon name="x" /></button></header>
        <div className="catalog-filters" role="group" aria-label="Filtrar por tipo">
          {FILTER_PILLS.map((pill) => (
            <button key={pill.id} type="button" className="filter-pill" aria-pressed={filters.type === pill.id} onClick={() => update({ type: pill.id, page: 1 })}>
              <Icon name={pill.icon} /><span>{pill.label}</span><span className="filter-count">{countFor(pill.id)}</span>
            </button>
          ))}
        </div>
        <div className="catalog-controls">
          <label className="catalog-search">
            <Icon name="search" /><span className="visually-hidden">Buscar</span>
            <input type="search" placeholder="Buscar: piscina, casa, casamento…" autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <SortMenu label="Ordenar" options={SORTS} value={filters.sort} onChange={(sort) => update({ sort, page: 1 })} />
        </div>
        <button type="button" className="btn btn-primary sheet-apply" onClick={() => setIsSheetOpen(false)}>Ver resultados</button>
      </div>
      <div className="active-chips" aria-label="Filtros ativos">
        {chips.map((chip) => (
          <button key={chip.key} type="button" className="active-chip" aria-label={`Remover filtro ${chip.label}`} onClick={() => clearChip(chip.key)}>
            <span>{chip.label}</span><Icon name="x" />
          </button>
        ))}
      </div>
    </div>
  );
}
