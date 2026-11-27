// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { LEGAL_PAGES } from './legalPages';

import '../styles/legal.css';

export function LegalLinks(): ReactNode {
  return (
    <nav className="legal-links" aria-label="Documentos legais">
      {LEGAL_PAGES.map((page) => <Link key={page.kind} to={`/${page.path}`}>{page.label}</Link>)}
    </nav>
  );
}
