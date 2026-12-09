// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { listAudit } from '@/api/reservationsApi';
import type { AuditEntry } from '@/api/types';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useListQuery } from '@/hooks/useListQuery';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { auditActionLabel } from '@/lib/labels';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';
import { ExportMenu } from '@/ui/ExportMenu';
import { FilterBar } from '@/ui/FilterBar';
import { PageHeader } from '@/ui/PageHeader';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

const SEARCH_DEBOUNCE_MS = 250;
const SORTABLE_COLUMNS = ['createdAt', 'actorName', 'action'];

const COLUMNS: readonly DataTableColumn<AuditEntry>[] = [
  { id: 'createdAt', header: 'Quando', isSortable: true, render: (entry) => formatDateTime(entry.createdAt) },
  { id: 'actorName', header: 'Quem', isSortable: true, render: (entry) => entry.actorName ?? 'Sistema' },
  { id: 'action', header: 'O quê', isSortable: true, render: (entry) => auditActionLabel(entry.action) },
];

export function AuditPage(): ReactNode {
  const listQuery = useListQuery({ multiKeys: [], sortableColumns: SORTABLE_COLUMNS });
  const debouncedSearch = useDebouncedValue(listQuery.search, SEARCH_DEBOUNCE_MS);
  const apiQuery = { ...listQuery.query, search: debouncedSearch };
  const list = useResource(() => listAudit(apiQuery), [JSON.stringify(apiQuery)]);
  const rows = list.data?.data ?? [];
  return (
    <>
      <PageHeader title="Atividade" subtitle="Registro de quem fez o quê no painel." />
      <FilterBar searchId="a-search" searchValue={listQuery.search} searchPlaceholder="Quem fez ou o que foi feito" onSearchChange={listQuery.setSearch} hasActiveFilters={listQuery.hasActiveFilters} onClear={listQuery.clear} total={list.data?.pagination.total}
        actions={<ExportMenu area="audit" query={apiQuery} total={list.data?.pagination.total} pageCount={rows.length} />}>
        <PeriodFilter id="a-period" label="Período" period={listQuery.period} onChange={listQuery.setPeriod} />
      </FilterBar>
      {list.isLoading && !list.data ? <LoadingState variant="rows" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Nada registrado neste período" hint="Mude a busca ou as datas, ou limpe os filtros." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Atividade do painel" columns={COLUMNS} rows={rows} getRowId={(entry) => entry.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort}
          renderCard={(entry) => <><strong>{auditActionLabel(entry.action)}</strong><small className="muted">{entry.actorName ?? 'Sistema'} · {formatDateTime(entry.createdAt)}</small></>} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} /> : null}
    </>
  );
}
