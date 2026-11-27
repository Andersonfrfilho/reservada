// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import type { DefinitionListParams } from '@adatechnology/notification-ui';

import { useListQuery } from '@/hooks/useListQuery';
import { Chip } from '@/ui/Chip';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { FilterBar } from '@/ui/FilterBar';
import { PaginationBar } from '@/ui/Pagination';
import { EmptyState } from '@/ui/StateViews';

type TemplateItem = DefinitionListParams['items'][number];

const SORTABLE_COLUMNS = ['label', 'channel'];
const CHANNEL_LABEL: Readonly<Record<string, string>> = { email: 'E-mail', whatsapp: 'WhatsApp', sms: 'SMS', push: 'Navegador', inbox: 'Sino do painel' };

function itemId(item: TemplateItem): string {
  return `${item.key}|${item.channel}|${item.locale}`;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function matches(item: TemplateItem, search: string): boolean {
  const needle = normalize(search.trim());
  return needle === '' || normalize(`${item.label} ${item.description ?? ''} ${item.key}`).includes(needle);
}

function compare(left: TemplateItem, right: TemplateItem, sortBy: string | undefined): number {
  if (sortBy === 'channel') return (CHANNEL_LABEL[left.channel] ?? '').localeCompare(CHANNEL_LABEL[right.channel] ?? '', 'pt-BR');
  return left.label.localeCompare(right.label, 'pt-BR');
}

function StatusCell({ item }: { readonly item: TemplateItem }): ReactNode {
  return <Chip tone={item.isCustomized ? 'amber' : 'gray'}>{item.isCustomized ? 'Editada' : 'Padrão'}</Chip>;
}

// The message list of the SDK editor on the panel's list rules: search first, zebra table, pagination bar with the total.
// The module hands the whole (small) set to the screen, so search, sorting and paging run here.
export function TemplateListTable({ items, selectedId, onSelect }: DefinitionListParams): ReactNode {
  const listQuery = useListQuery({ multiKeys: [], sortableColumns: SORTABLE_COLUMNS });
  const sorted = items.filter((item) => matches(item, listQuery.search)).sort((left, right) => compare(left, right, listQuery.sortBy) * (listQuery.sortDirection === 'desc' ? -1 : 1));
  const pageCount = Math.max(1, Math.ceil(sorted.length / listQuery.perPage));
  const page = Math.min(listQuery.page, pageCount);
  const rows = sorted.slice((page - 1) * listQuery.perPage, page * listQuery.perPage);
  const columns: readonly DataTableColumn<TemplateItem>[] = [
    { id: 'label', header: 'Mensagem', isSortable: true, render: (row) => <>{row.label}{itemId(row) === selectedId ? <><br /><small className="muted">Aberta abaixo</small></> : null}</> },
    { id: 'channel', header: 'Canal', isSortable: true, render: (row) => CHANNEL_LABEL[row.channel] ?? row.channel },
    { id: 'description', header: 'Quando é usada', render: (row) => row.description ?? '—' },
    { id: 'status', header: 'Modelo', render: (row) => <StatusCell item={row} /> },
  ];

  return (
    <div className="template-list">
      <FilterBar searchId="t-search" searchValue={listQuery.search} searchPlaceholder="Nome ou descrição da mensagem" onSearchChange={listQuery.setSearch} hasActiveFilters={listQuery.hasActiveFilters} onClear={listQuery.clear} total={sorted.length} />
      {rows.length === 0 ? <EmptyState title="Nenhuma mensagem encontrada" hint="Ajuste a busca para ver as mensagens." /> : (
        <DataTable label="Mensagens" columns={columns} rows={rows} getRowId={itemId} sortBy={listQuery.sortBy} sortDirection={listQuery.sortDirection} onSortChange={listQuery.setSort} onRowOpen={onSelect}
          renderCard={(row) => (
            <>
              <span className="row"><strong>{row.label}</strong><StatusCell item={row} /></span>
              <span className="muted">{CHANNEL_LABEL[row.channel] ?? row.channel}{row.description ? ` · ${row.description}` : ''}</span>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => onSelect(row)}>Editar</button>
            </>
          )} />
      )}
      <PaginationBar pagination={{ total: sorted.length, page, perPage: listQuery.perPage }} onPageChange={listQuery.setPage} onPerPageChange={listQuery.setPerPage} />
    </div>
  );
}
