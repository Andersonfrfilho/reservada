// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { ProductIntegration } from '@/api/integrationsApi';
import { formatDateTime } from '@/lib/format';
import type { SortDirection } from '@/hooks/useListQuery';
import { Chip } from '@/ui/Chip';
import { DataTable, type DataTableColumn } from '@/ui/DataTable';
import { FilterBar } from '@/ui/FilterBar';
import { EmptyState } from '@/ui/StateViews';
import { Tooltip } from '@/ui/Tooltip';

import { countDivergences, describeDivergences, describePortalStatus, describePushState, PORTAL_COLUMNS } from './integrationsLabels';

const SORTERS: Readonly<Record<string, (product: ProductIntegration) => string | number>> = {
  name: (product) => product.name.toLocaleLowerCase('pt-BR'),
  room: (product) => product.room?.name?.toLocaleLowerCase('pt-BR') ?? product.room?.id ?? '',
  lastPush: (product) => product.lastPush.at ?? '',
  divergences: countDivergences,
};

const roomLabel = (product: ProductIntegration): string => (product.room ? `${product.room.name ? `${product.room.name} (${product.room.id})` : `Quarto ${product.room.id}`} · propriedade ${product.room.propertyId}` : 'Não ligado');

function PortalPill({ product, portalId, isCard = false }: { readonly product: ProductIntegration; readonly portalId: (typeof PORTAL_COLUMNS)[number]['id']; readonly isCard?: boolean }): ReactNode {
  const pill = describePortalStatus(product.portals[portalId]);
  const chip = <Chip tone={pill.tone}>{pill.label}</Chip>;
  if (isCard) return chip;
  return <Tooltip text={pill.tooltip} isFocusable>{chip}</Tooltip>;
}

function Divergences({ product }: { readonly product: ProductIntegration }): ReactNode {
  const total = countDivergences(product);
  if (total === 0) return <Chip tone="gray">0</Chip>;
  return <Tooltip text={describeDivergences(product)}><Link className="integration-divergence" to="/empresa#portais" aria-label={`${total} divergências em ${product.name}: abrir Portais`}><Chip tone="red">{total}</Chip></Link></Tooltip>;
}

const COLUMNS: readonly DataTableColumn<ProductIntegration>[] = [
  { id: 'name', header: 'Produto', isSortable: true, render: (product) => <strong>{product.name}</strong> },
  { id: 'room', header: 'Quarto Beds24', isSortable: true, render: (product) => <span className={product.room ? undefined : 'muted'}>{roomLabel(product)}</span> },
  { id: 'lastPush', header: 'Último envio', isSortable: true, render: (product) => <span className="integration-push"><Chip tone={describePushState(product).tone}>{describePushState(product).label}</Chip>{product.lastPush.at ? <small className="muted">{formatDateTime(product.lastPush.at)}</small> : null}</span> },
  ...PORTAL_COLUMNS.map((portal): DataTableColumn<ProductIntegration> => ({ id: portal.id, header: portal.label, render: (product) => <PortalPill product={product} portalId={portal.id} /> })),
  { id: 'divergences', header: 'Divergências', isSortable: true, render: (product) => <Divergences product={product} /> },
];

function ProductCard({ product }: { readonly product: ProductIntegration }): ReactNode {
  const push = describePushState(product);
  return (
    <div className="integration-product-card">
      <strong>{product.name}</strong>
      <small className="muted">{roomLabel(product)}</small>
      <div className="integration-card-row"><span>Último envio</span><span className="integration-push"><Chip tone={push.tone}>{push.label}</Chip>{product.lastPush.at ? <small className="muted">{formatDateTime(product.lastPush.at)}</small> : null}</span></div>
      {PORTAL_COLUMNS.map((portal) => (
        <div key={portal.id} className="integration-card-row">
          <span>{portal.label}</span>
          <span className="integration-portal-state"><PortalPill product={product} portalId={portal.id} isCard /><small className="muted">{describePortalStatus(product.portals[portal.id]).tooltip}</small></span>
        </div>
      ))}
      <div className="integration-card-row"><span>Divergências</span><Link className="integration-divergence" to="/empresa#portais"><Chip tone={countDivergences(product) > 0 ? 'red' : 'gray'}>{describeDivergences(product)}</Chip></Link></div>
    </div>
  );
}

// A short list (one row per lodging unit): search and sort happen here, and every unit fits on one page.
export function ProductPortalsTable({ products }: { readonly products: readonly ProductIntegration[] }): ReactNode {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<string | undefined>(undefined);
  const [sortDirection, setSortDirection] = useState<SortDirection | undefined>(undefined);
  const needle = search.trim().toLocaleLowerCase('pt-BR');
  const filtered = products.filter((product) => needle === '' || product.name.toLocaleLowerCase('pt-BR').includes(needle) || (product.room?.name ?? '').toLocaleLowerCase('pt-BR').includes(needle));
  const sorter = sortBy ? SORTERS[sortBy] : undefined;
  const rows = sorter ? [...filtered].sort((left, right) => (sorter(left) < sorter(right) ? -1 : sorter(left) > sorter(right) ? 1 : 0) * (sortDirection === 'desc' ? -1 : 1)) : filtered;

  function handleSort(columnId: string): void {
    if (sortBy !== columnId) { setSortBy(columnId); setSortDirection('asc'); return; }
    if (sortDirection === 'asc') { setSortDirection('desc'); return; }
    setSortBy(undefined);
    setSortDirection(undefined);
  }

  return (
    <>
      <FilterBar searchId="integrations-search" searchValue={search} searchPlaceholder="Nome do produto ou do quarto" onSearchChange={setSearch} hasActiveFilters={search !== '' || sortBy !== undefined} total={rows.length}
        onClear={() => { setSearch(''); setSortBy(undefined); setSortDirection(undefined); }} />
      {rows.length === 0 ? <EmptyState title="Nenhum produto encontrado" hint="Mude a busca ou limpe os filtros." /> : (
        <DataTable label="Produtos nos portais" columns={COLUMNS} rows={rows} getRowId={(product) => product.packageId} sortBy={sortBy} sortDirection={sortDirection} onSortChange={handleSort} renderCard={(product) => <ProductCard product={product} />} />
      )}
    </>
  );
}
