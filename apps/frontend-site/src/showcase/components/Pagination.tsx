// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { Icon } from './Icon';

type PaginationProps = { readonly page: number; readonly totalPages: number; readonly onPage: (page: number) => void };

export function Pagination({ page, totalPages, onPage }: PaginationProps): ReactNode {
  if (totalPages <= 1) return <nav className="pagination" aria-label={t('offers.pagination.label')} />;
  return (
    <nav className="pagination" aria-label={t('offers.pagination.label')}>
      <button type="button" className="page-button is-step" aria-label={t('offers.pagination.previousPage')} disabled={page === 1} onClick={() => onPage(page - 1)}>
        <Icon name="chevron-left" /><span>{t('offers.pagination.previous')}</span>
      </button>
      <span className="page-numbers">
        {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => (
          <button key={number} type="button" className="page-button" aria-label={t('offers.pagination.pageNumber', { number })} aria-current={number === page ? 'page' : undefined} onClick={() => onPage(number)}>{number}</button>
        ))}
      </span>
      <span className="page-status">{t('offers.pagination.status', { page, totalPages })}</span>
      <button type="button" className="page-button is-step" aria-label={t('offers.pagination.nextPage')} disabled={page === totalPages} onClick={() => onPage(page + 1)}>
        <span>{t('offers.pagination.next')}</span><Icon name="chevron-right" />
      </button>
    </nav>
  );
}
