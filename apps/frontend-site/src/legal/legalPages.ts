// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { LegalPageKind } from '../api/types';

// The three public paths Meta (and any visitor) can open without logging in; the server prerenders the same text into the HTML.
export const LEGAL_PAGES: readonly { readonly kind: LegalPageKind; readonly path: string; readonly labelKey: string }[] = [
  { kind: 'privacy', path: 'privacidade', labelKey: 'legal.pages.privacy' },
  { kind: 'terms', path: 'termos', labelKey: 'legal.pages.terms' },
  { kind: 'deletion', path: 'exclusao-de-dados', labelKey: 'legal.pages.deletion' },
];
