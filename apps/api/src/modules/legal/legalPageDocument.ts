// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import { LEGAL_PAGE_KINDS, LEGAL_PAGE_SLUG } from './legal.constant';
import type { LegalPageView } from './legal.types';
import { escapeHtml, renderMarkdownToHtml } from './legalMarkdown';
import { legalTextOf } from './legalText';

// What the static handler writes into the site's index.html for a legal path, so crawlers that do not run scripts read the text.
export type LegalDocument = { readonly title: string; readonly description: string; readonly bodyHtml: string };

// The table menu (/cardapio) is drawn by the site's script; only its head (title, description) is prerendered.
export const MENU_PATH = 'cardapio';

export function buildMenuDocument(params: { readonly siteName: string; readonly summary: string; readonly locale?: SiteLocale }): LegalDocument {
  const text = legalTextOf(params.locale ?? 'pt-BR');
  const description = params.summary === '' ? text.menuDescription(params.siteName) : params.summary;
  return { title: text.menuTitle(params.siteName), description, bodyHtml: '' };
}

// The bio links page (/links) is also drawn by the script; its head makes the shared link show the company.
export const LINKS_PATH = 'links';

export function buildLinksDocument(params: { readonly siteName: string; readonly tagline: string; readonly locale?: SiteLocale }): LegalDocument {
  const description = params.tagline === '' ? legalTextOf(params.locale ?? 'pt-BR').linksDescription(params.siteName) : params.tagline;
  return { title: `Links — ${params.siteName}`, description, bodyHtml: '' };
}

export const LEGAL_SLUGS: ReadonlySet<string> = new Set(LEGAL_PAGE_KINDS.map((kind) => LEGAL_PAGE_SLUG[kind]));

export function buildLegalDocument(params: { readonly view: LegalPageView; readonly siteName: string; readonly locale?: SiteLocale }): LegalDocument {
  const { view } = params;
  const updatedLabel = legalTextOf(params.locale ?? view.locale).updatedLabel;
  const bodyHtml = [
    '<main class="catalog news-page news-post-page about-page" id="catalog">',
    '<article class="news-article">',
    `<header class="news-article-header"><h1>${escapeHtml(view.title)}</h1><p class="news-lede">${escapeHtml(updatedLabel)}: ${escapeHtml(view.updatedLabel)}</p></header>`,
    `<div class="news-prose">${renderMarkdownToHtml(view.markdown)}</div>`,
    '</article></main>',
  ].join('');
  return { title: `${view.title} — ${params.siteName}`, description: view.description, bodyHtml };
}
