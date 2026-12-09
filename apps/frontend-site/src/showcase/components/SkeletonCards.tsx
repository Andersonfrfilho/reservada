// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

// Placeholder cards with the shape of a stay card, shown while a list loads (and while the next page is revealed), so nothing jumps.
export function SkeletonCards({ count = 3, label }: { readonly count?: number; readonly label: string }): ReactNode {
  return (
    <div className="skeleton-cards" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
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
