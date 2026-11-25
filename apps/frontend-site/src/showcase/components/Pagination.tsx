// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from './Icon';

type PaginationProps = { readonly page: number; readonly totalPages: number; readonly onPage: (page: number) => void };

export function Pagination({ page, totalPages, onPage }: PaginationProps): ReactNode {
  if (totalPages <= 1) return <nav className="pagination" aria-label="Páginas" />;
  return (
    <nav className="pagination" aria-label="Páginas">
      <button type="button" className="page-button is-step" aria-label="Página anterior" disabled={page === 1} onClick={() => onPage(page - 1)}>
        <Icon name="chevron-left" /><span>Anterior</span>
      </button>
      <span className="page-numbers">
        {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => (
          <button key={number} type="button" className="page-button" aria-label={`Página ${number}`} aria-current={number === page ? 'page' : undefined} onClick={() => onPage(number)}>{number}</button>
        ))}
      </span>
      <span className="page-status">Página {page} de {totalPages}</span>
      <button type="button" className="page-button is-step" aria-label="Próxima página" disabled={page === totalPages} onClick={() => onPage(page + 1)}>
        <span>Próxima</span><Icon name="chevron-right" />
      </button>
    </nav>
  );
}
