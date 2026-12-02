// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '../../../api/src/shared/i18n/siteLocales';

import { registerMessages, type MessageTree } from './messages';

type ScopeModules = Readonly<Record<string, MessageTree>>;
type LazyScopeModules = Readonly<Record<string, () => Promise<MessageTree>>>;

// Portuguese ships in the main bundle (it is the fallback); the other languages load as one chunk per scope, only for their own URL.
// The `i18n` scope (switcher and first-visit suggestion) ships for every language: the suggestion is written in the browser's language.
const PORTUGUESE = import.meta.glob<MessageTree>('./locales/pt-BR/*.locale.json', { eager: true, import: 'default' }) as ScopeModules;
const SWITCHER = import.meta.glob<MessageTree>('./locales/*/i18n.locale.json', { eager: true, import: 'default' }) as ScopeModules;
const LAZY: Readonly<Record<Exclude<SiteLocale, 'pt-BR'>, LazyScopeModules>> = {
  en: import.meta.glob<MessageTree>(['./locales/en/*.locale.json', '!./locales/en/i18n.locale.json'], { import: 'default' }),
  es: import.meta.glob<MessageTree>(['./locales/es/*.locale.json', '!./locales/es/i18n.locale.json'], { import: 'default' }),
  'zh-CN': import.meta.glob<MessageTree>(['./locales/zh-CN/*.locale.json', '!./locales/zh-CN/i18n.locale.json'], { import: 'default' }),
};

function localeOf(path: string): SiteLocale {
  return path.split('/')[2] as SiteLocale;
}

function scopeName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace('.locale.json', '');
}

export async function loadMessages(locale: SiteLocale): Promise<void> {
  registerMessages(DEFAULT_SITE_LOCALE, Object.fromEntries(Object.entries(PORTUGUESE).map(([path, tree]) => [scopeName(path), tree])));
  for (const [path, tree] of Object.entries(SWITCHER)) registerMessages(localeOf(path), { i18n: tree });
  if (locale === 'pt-BR') return;
  const entries = await Promise.all(Object.entries(LAZY[locale]).map(async ([path, load]) => [scopeName(path), await load()] as const));
  registerMessages(locale, Object.fromEntries(entries));
}
