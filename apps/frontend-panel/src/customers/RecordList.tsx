// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SortDirection } from '@/hooks/useListQuery';
import { useResource } from '@/hooks/useResource';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { FilterBar } from '@/ui/FilterBar';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

import { fetchRecordPage, type RecordTabName } from './customerRecordApi';

type ListQuery = {
  readonly query: Record<string, string | number | undefined>;
  readonly hasActiveFilters: boolean;
  readonly sortBy: string | undefined;
  readonly sortDirection: SortDirection | undefined;
  readonly clear: () => void;
  readonly setSort: (columnId: string) => void;
  readonly setPage: (page: number) => void;
  readonly setPerPage: (perPage: number) => void;
};

type RecordListProps<TRow extends { readonly id: string }> = {
  readonly customerId: string;
  readonly tab: RecordTabName;
  readonly label: string;
  readonly listQuery: ListQuery;
  readonly columns: readonly DataTableColumn<TRow>[];
  readonly renderCard: (row: TRow) => ReactNode;
  readonly onRowOpen?: (row: TRow) => void;
  // Structured filters; the free-text search is not part of the record tabs.
  readonly filters?: ReactNode;
  readonly emptyTitle: string;
  readonly emptyHint: string;
};

// One tab of the client's record: filter bar, server-paginated sortable table and the loading, empty and error states, all driven by the URL.
export function RecordList<TRow extends { readonly id: string }>(props: RecordListProps<TRow>): ReactNode {
  const { customerId, tab, listQuery } = props;
  const list = useResource(() => fetchRecordPage<TRow>({ customerId, tab, query: listQuery.query }), [customerId, tab, JSON.stringify(listQuery.query)]);
  const rows = list.data?.data ?? [];
  return (
    <>
      {props.filters ? <FilterBar searchId={`f-record-${tab}`} searchValue="" searchPlaceholder="" onSearchChange={() => undefined} hasActiveFilters={listQuery.hasActiveFilters} onClear={listQuery.clear} isSearchHidden>{props.filters}</FilterBar> : null}
      {list.isLoading && !list.data ? <LoadingState label="Carregando…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title={props.emptyTitle} hint={listQuery.hasActiveFilters ? 'Nada com esses filtros. Limpe os filtros para ver tudo.' : props.emptyHint} /> : null}
      {rows.length > 0 ? (
        <DataTable label={props.label} columns={props.columns} rows={rows} getRowId={(row) => row.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection}
          onSortChange={listQuery.setSort} renderCard={props.renderCard} {...(props.onRowOpen ? { onRowOpen: props.onRowOpen } : {})} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} /> : null}
    </>
  );
}
