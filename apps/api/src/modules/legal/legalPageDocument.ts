// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { LEGAL_PAGE_KINDS, LEGAL_PAGE_SLUG } from './legal.constant';
import type { LegalPageView } from './legal.types';
import { escapeHtml, renderMarkdownToHtml } from './legalMarkdown';

// What the static handler writes into the site's index.html for a legal path, so crawlers that do not run scripts read the text.
export type LegalDocument = { readonly title: string; readonly description: string; readonly bodyHtml: string };

export const LEGAL_SLUGS: ReadonlySet<string> = new Set(LEGAL_PAGE_KINDS.map((kind) => LEGAL_PAGE_SLUG[kind]));

export function buildLegalDocument(params: { readonly view: LegalPageView; readonly siteName: string }): LegalDocument {
  const { view } = params;
  const bodyHtml = [
    '<main class="catalog news-page news-post-page about-page" id="catalog">',
    '<article class="news-article">',
    `<header class="news-article-header"><h1>${escapeHtml(view.title)}</h1><p class="news-lede">Última atualização: ${escapeHtml(view.updatedLabel)}</p></header>`,
    `<div class="news-prose">${renderMarkdownToHtml(view.markdown)}</div>`,
    '</article></main>',
  ].join('');
  return { title: `${view.title} — ${params.siteName}`, description: view.description, bodyHtml };
}
