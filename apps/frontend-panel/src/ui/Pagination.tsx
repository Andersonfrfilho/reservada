// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Pagination as PaginationData } from '@/api/types';
import { PER_PAGE_OPTIONS } from '@/hooks/useListQuery';
import { SelectMenu } from '@/ui/SelectMenu';

type PaginationProps = {
  readonly pagination: PaginationData;
  readonly onPageChange: (page: number) => void;
  // Without it the "per page" selector is hidden (lists that have a fixed size).
  readonly onPerPageChange?: (perPage: number) => void;
};

// The one pagination bar of the panel: range and total, items per page, previous/next with the current page.
export function PaginationBar({ pagination, onPageChange, onPerPageChange }: PaginationProps): ReactNode {
  const pageCount = Math.max(1, Math.ceil(pagination.total / pagination.perPage));
  if (pagination.total === 0) return null;
  const first = (pagination.page - 1) * pagination.perPage + 1;
  const last = Math.min(pagination.page * pagination.perPage, pagination.total);
  return (
    <nav className="pagination" aria-label="Paginação">
      <span className="pagination-range" role="status">Mostrando <strong>{first}–{last}</strong> de <strong>{pagination.total}</strong></span>
      {onPerPageChange ? (
        <div className="pagination-per-page"><span>Por página</span>
          <SelectMenu id="per-page" label="Itens por página" value={String(pagination.perPage)} onChange={(next) => onPerPageChange(Number(next))}
            options={PER_PAGE_OPTIONS.map((size) => ({ id: String(size), label: String(size) }))} /></div>
      ) : null}
      <div className="pagination-steps">
        <button type="button" className="btn btn-secondary btn-small" disabled={pagination.page <= 1} onClick={() => onPageChange(pagination.page - 1)}>Anterior</button>
        <span>Página {pagination.page} de {pageCount}</span>
        <button type="button" className="btn btn-secondary btn-small" disabled={pagination.page >= pageCount} onClick={() => onPageChange(pagination.page + 1)}>Próxima</button>
      </div>
    </nav>
  );
}
