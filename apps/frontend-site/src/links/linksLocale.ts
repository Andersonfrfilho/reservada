// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The links page reads the visitor's language from `?lang=` (pt, en, es, zh) and, without it, from the page's <html lang>.
// When the site's own language routing lands, this is the single place to point at it.
const SUPPORTED: Readonly<Record<string, string>> = { pt: 'pt-BR', en: 'en', es: 'es', zh: 'zh-CN' };

export function resolveLinksLocale(params: { readonly search: string; readonly documentLanguage: string }): string {
  const requested = new URLSearchParams(params.search).get('lang') ?? params.documentLanguage;
  const language = requested.trim().toLowerCase().split('-')[0] ?? '';
  return SUPPORTED[language] ?? 'pt-BR';
}
