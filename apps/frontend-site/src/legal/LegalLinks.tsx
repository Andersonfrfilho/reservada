// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../i18n/messages';
import { LEGAL_PAGES } from './legalPages';

import '../styles/legal.css';

export function LegalLinks(): ReactNode {
  return (
    <nav className="legal-links" aria-label={t('legal.linksLabel')}>
      {LEGAL_PAGES.map((page) => <Link key={page.kind} to={`/${page.path}`}>{t(page.labelKey)}</Link>)}
    </nav>
  );
}
