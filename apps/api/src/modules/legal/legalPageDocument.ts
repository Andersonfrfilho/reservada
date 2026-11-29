// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { LEGAL_PAGE_KINDS, LEGAL_PAGE_SLUG } from './legal.constant';
import type { LegalPageView } from './legal.types';
import { escapeHtml, renderMarkdownToHtml } from './legalMarkdown';

// What the static handler writes into the site's index.html for a legal path, so crawlers that do not run scripts read the text.
export type LegalDocument = { readonly title: string; readonly description: string; readonly bodyHtml: string };

// The table menu (/cardapio) is drawn by the site's script; only its head (title, description) is prerendered.
export const MENU_PATH = 'cardapio';

export function buildMenuDocument(params: { readonly siteName: string; readonly summary: string }): LegalDocument {
  const description = params.summary === '' ? `Cardápio do ${params.siteName}: veja os pratos e faça seu pedido antecipado.` : params.summary;
  return { title: `Cardápio — ${params.siteName}`, description, bodyHtml: '' };
}

// The bio links page (/links) is also drawn by the script; its head makes the shared link show the company.
export const LINKS_PATH = 'links';

export function buildLinksDocument(params: { readonly siteName: string; readonly tagline: string }): LegalDocument {
  const description = params.tagline === '' ? `Todos os links do ${params.siteName}: reservas, contato e mais.` : params.tagline;
  return { title: `Links — ${params.siteName}`, description, bodyHtml: '' };
}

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
