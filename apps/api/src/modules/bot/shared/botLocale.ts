// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { AsyncLocalStorage } from 'node:async_hooks';

import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';

type BotLocaleScope = { locale: SiteLocale | undefined };

// One scope per inbound message: the hook that reads the contact sets the language, every robot text rendered afterwards in the same turn uses it.
const scope = new AsyncLocalStorage<BotLocaleScope>();

export function runWithBotLocale<TResult>(run: () => Promise<TResult>): Promise<TResult> {
  return scope.run({ locale: undefined }, run);
}

export function setBotLocale(locale: SiteLocale | undefined): void {
  const current = scope.getStore();
  if (current) current.locale = locale;
}

// Outside an inbound turn (staff replies, tests) there is no scope: Portuguese.
export function currentBotLocale(): SiteLocale {
  return scope.getStore()?.locale ?? DEFAULT_SITE_LOCALE;
}
