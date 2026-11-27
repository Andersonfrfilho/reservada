// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { LegalPageKind, LegalPlaceholderName } from './legal.constant';

export type LegalValues = Readonly<Record<LegalPlaceholderName, string>>;

// What the site and the crawlers receive for one page; the markdown is already filled with the company's data.
export type LegalPageView = {
  readonly kind: LegalPageKind;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly markdown: string;
  readonly updatedOn: string;
  readonly updatedLabel: string;
  readonly isCustom: boolean;
};

// Owner text stored in site_settings.legalPages: empty/absent = the generic template.
export type StoredLegalPage = { readonly body: string; readonly updatedOn: string };
