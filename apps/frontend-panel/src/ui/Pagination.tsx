// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Pagination as PaginationData } from '@/api/types';

type PaginationProps = { pagination: PaginationData; onPageChange: (page: number) => void };

export function PaginationBar({ pagination, onPageChange }: PaginationProps): ReactNode {
  const pageCount = Math.max(1, Math.ceil(pagination.total / pagination.perPage));
  if (pageCount <= 1) return null;
  return (
    <nav className="pagination" aria-label="Paginação">
      <button type="button" className="btn btn-secondary" disabled={pagination.page <= 1} onClick={() => onPageChange(pagination.page - 1)}>Anterior</button>
      <span>Página {pagination.page} de {pageCount}</span>
      <button type="button" className="btn btn-secondary" disabled={pagination.page >= pageCount} onClick={() => onPageChange(pagination.page + 1)}>Próxima</button>
    </nav>
  );
}
