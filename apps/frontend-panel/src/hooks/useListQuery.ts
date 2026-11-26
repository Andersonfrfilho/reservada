// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { normalizeIsoDate } from '@/ui/dateRange/periodHelpers';

export type SortDirection = 'asc' | 'desc';
export const DEFAULT_PER_PAGE = 20;
export const PER_PAGE_OPTIONS = [10, 20, 50, 100] as const;

type ListQueryConfig<TMultiKey extends string> = { readonly multiKeys: readonly TMultiKey[]; readonly sortableColumns: readonly string[] };

// Every list state lives in the URL: q, from, to, sortBy, sortDirection, page, perPage and one comma-separated param per multi-select filter.
export function useListQuery<TMultiKey extends string>(config: ListQueryConfig<TMultiKey>) {
  const { values, update } = useUrlFilters<string>(['q', 'from', 'to', 'sortBy', 'sortDirection', 'page', 'perPage', ...config.multiKeys]);
  const read = (key: string): string => values[key] ?? '';
  const multi = Object.fromEntries(config.multiKeys.map((key) => [key, read(key).split(',').filter(Boolean)])) as Record<TMultiKey, string[]>;
  const sortBy = config.sortableColumns.includes(read('sortBy')) ? read('sortBy') : undefined;
  const sortDirection: SortDirection | undefined = sortBy === undefined ? undefined : read('sortDirection') === 'desc' ? 'desc' : 'asc';
  const perPage = (PER_PAGE_OPTIONS as readonly number[]).includes(Number(read('perPage'))) ? Number(read('perPage')) : DEFAULT_PER_PAGE;
  const page = Math.max(Number.parseInt(read('page'), 10) || 1, 1);
  const period = { from: normalizeIsoDate(read('from')), to: normalizeIsoDate(read('to')) };
  const hasActiveFilters = read('q') !== '' || period.from !== '' || period.to !== '' || sortBy !== undefined || config.multiKeys.some((key) => multi[key].length > 0);

  const query = {
    search: read('q'), ...period, ...(sortBy === undefined ? {} : { sortBy, sortDirection: sortDirection ?? 'asc' }), page, perPage,
    ...Object.fromEntries(config.multiKeys.map((key) => [key, multi[key].join(',')])),
  } as Record<string, string | number | undefined>;

  return {
    search: read('q'), multi, period, sortBy, sortDirection, page, perPage, query, hasActiveFilters,
    setSearch: (text: string): void => update({ q: text, page: '' }),
    setPeriod: (next: { from: string; to: string }): void => update({ ...next, page: '' }),
    setMulti: (key: TMultiKey, selected: readonly string[]): void => update({ [key]: selected.join(','), page: '' } as Record<string, string>),
    // neutral -> asc -> desc -> neutral
    setSort: (columnId: string): void => {
      const next = sortBy !== columnId ? { sortBy: columnId, sortDirection: 'asc' } : sortDirection === 'asc' ? { sortBy: columnId, sortDirection: 'desc' } : { sortBy: '', sortDirection: '' };
      update({ ...next, page: '' });
    },
    setPage: (next: number): void => update({ page: next > 1 ? String(next) : '' }),
    setPerPage: (next: number): void => update({ perPage: next === DEFAULT_PER_PAGE ? '' : String(next), page: '' }),
    clear: (): void => update(Object.fromEntries(['q', 'from', 'to', 'sortBy', 'sortDirection', 'page', ...config.multiKeys].map((key) => [key, ''])) as Record<string, string>),
  };
}
