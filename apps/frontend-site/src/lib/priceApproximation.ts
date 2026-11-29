// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildApproximateAmount, currencyForLocale, type ExchangeRatesSnapshot } from '@adatechnology/exchange-rates-contracts';

import { PRICE_BASE_CURRENCY, SITE_LOCALE_CURRENCIES } from '../../../api/src/shared/i18n/siteCurrencies';

const SOURCE_MESSAGE_KEYS: Readonly<Record<string, string>> = { 'bcb-ptax': 'common.price.sources.bcbPtax', frankfurter: 'common.price.sources.frankfurter' };

export type PriceApproximation = {
  readonly text: string;
  readonly tooltip: { readonly oneUnit: string; readonly rate: string; readonly date: string; readonly sourceKey: string | undefined; readonly sourceName: string };
};

// Pure: the "≈ US$ 395" and what the tooltip needs. Nothing without a currency for the language or without a rate.
export function buildPriceApproximation(params: { readonly cents: number; readonly locale: string; readonly snapshot: ExchangeRatesSnapshot | undefined }): PriceApproximation | undefined {
  const { cents, locale, snapshot } = params;
  const currency = currencyForLocale({ map: SITE_LOCALE_CURRENCIES, locale, base: PRICE_BASE_CURRENCY });
  const rate = currency === undefined ? undefined : snapshot?.rates[currency];
  if (currency === undefined || rate === undefined || snapshot?.base !== PRICE_BASE_CURRENCY) return undefined;
  const amount = buildApproximateAmount({ amountCents: cents, base: PRICE_BASE_CURRENCY, currency, locale, rate });
  if (amount === undefined) return undefined;
  const { oneUnit, rateInBase, date, source } = amount.tooltip;
  return { text: amount.text, tooltip: { oneUnit, rate: rateInBase, date, sourceKey: SOURCE_MESSAGE_KEYS[source], sourceName: source } };
}
