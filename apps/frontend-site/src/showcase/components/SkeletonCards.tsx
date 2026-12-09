// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

// Placeholder cards with the shape of a stay card, shown while a list loads (and while the next page is revealed), so nothing jumps.
export function SkeletonCards({ count = 3, label, hasHeading = false }: { readonly count?: number; readonly label: string; readonly hasHeading?: boolean }): ReactNode {
  return (
    <div className="skeleton-cards" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {hasHeading && <div className="skeleton-heading" aria-hidden="true"><i className="skeleton skeleton-eyebrow" /><i className="skeleton skeleton-title" /></div>}
      <div className="stay-list" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="stay-card skeleton-card">
            <i className="skeleton skeleton-photo" />
            <div className="stay-body">
              <i className="skeleton skeleton-line is-title" />
              <i className="skeleton skeleton-line" />
              <i className="skeleton skeleton-line is-short" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
