// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatMessage, type MessageParams } from '../../../api/src/shared/i18n/formatMessage';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '../../../api/src/shared/i18n/siteLocales';

import { CURRENT_LOCALE } from './currentLocale';

export type MessageTree = { readonly [key: string]: string | MessageTree };

const catalogs = new Map<SiteLocale, Map<string, MessageTree>>();

// One scope = one `<scope>.locale.json`; its keys are read as `t('<scope>.path.to.key')`.
export function registerMessages(locale: SiteLocale, scopes: Readonly<Record<string, MessageTree>>): void {
  const catalog = catalogs.get(locale) ?? new Map<string, MessageTree>();
  for (const [scope, tree] of Object.entries(scopes)) catalog.set(scope, tree);
  catalogs.set(locale, catalog);
}

function lookup(locale: SiteLocale, key: string): string | undefined {
  const [scope = '', ...path] = key.split('.');
  let node: string | MessageTree | undefined = catalogs.get(locale)?.get(scope);
  for (const segment of path) {
    if (node === undefined || typeof node === 'string') return undefined;
    node = node[segment];
  }
  return typeof node === 'string' ? node : undefined;
}

type TranslateInLocaleParams = { readonly locale: SiteLocale; readonly key: string; readonly params?: MessageParams };

// Missing in the visitor's language → Portuguese → the key itself (visible, never blank).
export function translateIn({ locale, key, params }: TranslateInLocaleParams): string {
  const template = lookup(locale, key) ?? lookup(DEFAULT_SITE_LOCALE, key) ?? key;
  return formatMessage({ template, locale, ...(params ? { params } : {}) });
}

export function t(key: string, params?: MessageParams): string {
  return translateIn({ locale: CURRENT_LOCALE, key, ...(params ? { params } : {}) });
}

export function hasMessage(key: string): boolean {
  return lookup(CURRENT_LOCALE, key) !== undefined || lookup(DEFAULT_SITE_LOCALE, key) !== undefined;
}
