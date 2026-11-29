// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';

type NewsPaginationProps = { readonly page: number; readonly totalPages: number; readonly getPageHref: (page: number) => string };

// Panel-style pagination as links (every page stays addressable); same classes as the catalog pager.
export function NewsPagination({ page, totalPages, getPageHref }: NewsPaginationProps): ReactNode {
  if (totalPages <= 1) return null;
  const numbers = Array.from({ length: totalPages }, (_, index) => index + 1);
  return (
    <nav className="pagination" aria-label={t('news.pagination.label')}>
      {page > 1
        ? <Link className="page-button is-step" to={getPageHref(page - 1)} aria-label={t('news.pagination.previousPage')}><Icon name="chevron-left" /><span>{t('news.pagination.previous')}</span></Link>
        : <span className="page-button is-step is-disabled" aria-hidden="true"><Icon name="chevron-left" /><span>{t('news.pagination.previous')}</span></span>}
      <span className="page-numbers">
        {numbers.map((number) => (
          <Link key={number} className="page-button" to={getPageHref(number)} aria-label={t('news.pagination.pageNumber', { number })} {...(number === page ? { 'aria-current': 'page' as const } : {})}>{number}</Link>
        ))}
      </span>
      <span className="page-status">{t('news.pagination.status', { page, totalPages })}</span>
      {page < totalPages
        ? <Link className="page-button is-step" to={getPageHref(page + 1)} aria-label={t('news.pagination.nextPage')}><span>{t('news.pagination.next')}</span><Icon name="chevron-right" /></Link>
        : <span className="page-button is-step is-disabled" aria-hidden="true"><span>{t('news.pagination.next')}</span><Icon name="chevron-right" /></span>}
    </nav>
  );
}
