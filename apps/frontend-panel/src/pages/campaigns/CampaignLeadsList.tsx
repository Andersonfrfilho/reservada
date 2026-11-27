// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { listCampaignLeads, type CampaignLead } from '@/api/campaignsApi';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useListQuery } from '@/hooks/useListQuery';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';
import { ExportMenu } from '@/ui/ExportMenu';
import { FilterBar } from '@/ui/FilterBar';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/ui/StateViews';

const SEARCH_DEBOUNCE_MS = 250;
const SORTABLE_COLUMNS = ['createdAt', 'name', 'email'];

const COLUMNS: readonly DataTableColumn<CampaignLead>[] = [
  { id: 'name', header: 'Nome', isSortable: true, render: (lead) => lead.name ?? 'Sem nome' },
  { id: 'phone', header: 'Telefone', render: (lead) => lead.phoneFormatted },
  { id: 'email', header: 'E-mail', isSortable: true, render: (lead) => lead.email },
  { id: 'couponCode', header: 'Cupom', render: (lead) => <code className="template-key">{lead.couponCode}</code> },
  { id: 'createdAt', header: 'Pedido em', isSortable: true, render: (lead) => formatDateTime(lead.createdAt) },
];

// Everyone who left a contact for the coupon; the list, its export and the customer tag all come from the same lead row.
export function CampaignLeadsList({ refreshKey }: { readonly refreshKey: number }): ReactNode {
  const listQuery = useListQuery({ multiKeys: [], sortableColumns: SORTABLE_COLUMNS });
  const debouncedSearch = useDebouncedValue(listQuery.search, SEARCH_DEBOUNCE_MS);
  const apiQuery = { ...listQuery.query, search: debouncedSearch };
  const list = useResource(() => listCampaignLeads(apiQuery), [JSON.stringify(apiQuery), refreshKey]);
  const rows = list.data?.data ?? [];
  return (
    <section className="card" aria-labelledby="leads-title">
      <h2 id="leads-title">Quem pediu o cupom</h2>
      <FilterBar searchId="lead-search" searchValue={listQuery.search} searchPlaceholder="Nome, e-mail ou telefone" onSearchChange={listQuery.setSearch} hasActiveFilters={listQuery.hasActiveFilters} onClear={listQuery.clear} total={list.data?.pagination.total}
        actions={<ExportMenu area="campaign-leads" query={apiQuery} total={list.data?.pagination.total} pageCount={rows.length} />}>
        <PeriodFilter id="lead-period" label="Período" period={listQuery.period} onChange={listQuery.setPeriod} />
      </FilterBar>
      {list.isLoading && !list.data ? <LoadingState label="Carregando contatos…" /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <EmptyState title="Ninguém pediu o cupom ainda" hint="Quando alguém deixar o contato no site, aparece aqui. Ajuste a busca ou o período se esperava alguém." /> : null}
      {rows.length > 0 ? (
        <DataTable label="Contatos do cupom" columns={COLUMNS} rows={rows} getRowId={(lead) => lead.id} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort}
          renderCard={(lead) => <><strong>{lead.name ?? 'Sem nome'}</strong><span className="muted">{lead.phoneFormatted} · {lead.email}</span><small className="muted">{formatDateTime(lead.createdAt)}</small></>} />
      ) : null}
      {list.data ? <PaginationBar pagination={list.data.pagination} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} /> : null}
    </section>
  );
}
