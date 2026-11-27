// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { LegalPageKind } from '../api/types';

// The three public paths Meta (and any visitor) can open without logging in; the server prerenders the same text into the HTML.
export const LEGAL_PAGES: readonly { readonly kind: LegalPageKind; readonly path: string; readonly label: string }[] = [
  { kind: 'privacy', path: 'privacidade', label: 'Política de Privacidade' },
  { kind: 'terms', path: 'termos', label: 'Termos de Uso' },
  { kind: 'deletion', path: 'exclusao-de-dados', label: 'Exclusão de dados' },
];
