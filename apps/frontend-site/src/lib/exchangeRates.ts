// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { exchangeRatesSnapshotSchema, type ExchangeRatesSnapshot } from '@adatechnology/exchange-rates-contracts';

import { publicApi } from '../api/publicApi';
import { CURRENT_LOCALE } from '../i18n/currentLocale';

import { buildPriceApproximation, type PriceApproximation } from './priceApproximation';

const LOAD_TIMEOUT_MILLISECONDS = 1500;
let snapshot: ExchangeRatesSnapshot | undefined;

// Fetched once per page load, only for the languages that show a conversion; a slow or failed answer simply means no conversion.
export async function loadExchangeRates(): Promise<void> {
  if (CURRENT_LOCALE === 'pt-BR') return;
  const fetched = publicApi.fetchExchangeRates().then((body) => {
    const parsed = exchangeRatesSnapshotSchema.safeParse(body);
    if (parsed.success) snapshot = parsed.data;
  }).catch(() => undefined);
  await Promise.race([fetched, new Promise<void>((resolve) => setTimeout(resolve, LOAD_TIMEOUT_MILLISECONDS))]);
}

export function approximatePrice(cents: number): PriceApproximation | undefined {
  return buildPriceApproximation({ cents, locale: CURRENT_LOCALE, snapshot });
}

export function setExchangeRatesForTest(next: ExchangeRatesSnapshot | undefined): void {
  snapshot = next;
}
