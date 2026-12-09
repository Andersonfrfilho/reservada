// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

// Placeholder with the footprint of an article page (cover, title, paragraphs), so the page does not jump when the text arrives.
export function ArticleSkeleton({ label }: { readonly label: string }): ReactNode {
  return (
    <div className="skeleton-article" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        <i className="skeleton skeleton-cover" />
        <i className="skeleton skeleton-line is-title" />
        <i className="skeleton skeleton-line" />
        <i className="skeleton skeleton-line" />
        <i className="skeleton skeleton-line is-short" />
      </div>
    </div>
  );
}
