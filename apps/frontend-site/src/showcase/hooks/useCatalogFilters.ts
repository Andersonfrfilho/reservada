// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSearchParams } from 'react-router-dom';

import { t } from '../../i18n/messages';
import { CATALOG_TYPES, type Offer } from '../offer.types';

export const ALL_TYPES = 'todos';
export const PAGE_SIZE = 6;
export const SORTS = [
  { id: 'relevancia', get label(): string { return t('catalog.sort.relevance'); } },
  { id: 'preco', get label(): string { return t('catalog.sort.lowestPrice'); } },
  { id: 'capacidade', get label(): string { return t('catalog.sort.largestCapacity'); } },
] as const;

export type CatalogFilters = {
  readonly type: string;
  readonly sort: string;
  readonly query: string;
  readonly page: number;
  readonly update: (changes: Partial<{ type: string; sort: string; query: string; page: number }>) => void;
};

// produtos.html state lives in the URL (?tipo, ?ordem, ?busca, ?pagina), as in products-page.js.
export function useCatalogFilters(): CatalogFilters {
  const [params, setParams] = useSearchParams();
  const tipo = params.get('tipo') ?? '';
  const ordem = params.get('ordem') ?? '';
  const state = {
    type: CATALOG_TYPES.some((entry) => entry.id === tipo) ? tipo : ALL_TYPES,
    sort: SORTS.some((entry) => entry.id === ordem) ? ordem : SORTS[0].id,
    query: params.get('busca') ?? '',
    page: Math.max(1, Number.parseInt(params.get('pagina') ?? '1', 10) || 1),
  };

  function update(changes: Partial<{ type: string; sort: string; query: string; page: number }>): void {
    const next = { ...state, ...changes };
    const search = new URLSearchParams();
    if (next.type !== ALL_TYPES) search.set('tipo', next.type);
    if (next.sort !== SORTS[0].id) search.set('ordem', next.sort);
    if (next.query !== '') search.set('busca', next.query);
    if (next.page > 1) search.set('pagina', String(next.page));
    setParams(search, { replace: true });
  }

  return { ...state, update };
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function matchesQuery(offer: Offer, query: string): boolean {
  if (query === '') return true;
  const haystack = normalize([offer.title, offer.summary, offer.eyebrow, ...offer.pills.map((pill) => pill.label)].join(' '));
  return normalize(query).split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
}

export function typeOf(offer: Offer): string {
  return CATALOG_TYPES.find((entry) => entry.kind === offer.kind)?.id ?? ALL_TYPES;
}

export function sortOffers(offers: readonly Offer[], sort: string): readonly Offer[] {
  if (sort === 'preco') return [...offers].sort((first, second) => (first.priceCents ?? Number.POSITIVE_INFINITY) - (second.priceCents ?? Number.POSITIVE_INFINITY));
  if (sort === 'capacidade') return [...offers].sort((first, second) => second.capacity - first.capacity);
  return offers;
}
