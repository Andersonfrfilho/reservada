// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { BrandImage } from './BrandImage';

// "rows" is for lists and tables and "form" (the default) for sections, forms and pages: placeholder blocks with roughly the size of the real
// content, so the page does not jump when the data arrives. "spinner" is only for a spot too small to hold a skeleton.
export function LoadingState({ label = 'Carregando…', variant = 'form', rows = 6 }: { label?: string; variant?: 'spinner' | 'rows' | 'form'; rows?: number }): ReactNode {
  if (variant === 'form') {
    return (
      <div className="skeleton-form" role="status" aria-busy="true">
        <span className="sr-only">{label}</span>
        <div aria-hidden="true">
          <i className="skeleton skeleton-heading" />
          {Array.from({ length: Math.min(rows, 4) }, (_, index) => <div key={index} className="skeleton-field"><i className="skeleton skeleton-label" /><i className="skeleton skeleton-input" /></div>)}
        </div>
      </div>
    );
  }
  if (variant === 'rows') {
    return (
      <div className="skeleton-rows" role="status" aria-busy="true">
        <span className="sr-only">{label}</span>
        {Array.from({ length: rows }, (_, index) => <div key={index} className="skeleton-row" aria-hidden="true"><i className="skeleton skeleton-cell is-short" /><i className="skeleton skeleton-cell" /><i className="skeleton skeleton-cell is-medium" /><i className="skeleton skeleton-cell is-short" /></div>)}
      </div>
    );
  }
  return (
    <div className="state-view" role="status">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }): ReactNode {
  return (
    <div className="state-view">
      <BrandImage variant="mark" alt="" height={48} />
      <h3>{title}</h3>
      {hint ? <p>{hint}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }): ReactNode {
  return (
    <div className="state-view is-error" role="alert">
      <h3>Não deu para carregar</h3>
      <p>{message}</p>
      {onRetry ? <button type="button" className="btn btn-secondary" onClick={onRetry}>Tentar de novo</button> : null}
    </div>
  );
}
