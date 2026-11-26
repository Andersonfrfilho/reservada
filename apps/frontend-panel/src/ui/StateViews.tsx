// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { BrandImage } from './BrandImage';

export function LoadingState({ label = 'Carregando…' }: { label?: string }): ReactNode {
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
