// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createExchangeRatesModule, type ExchangeRatesModule } from '@adatechnology/exchange-rates-module';

import type { Database } from '@/infra/database/connection';
import { createLogger } from '@/shared/logging/logger';
import { PRICE_BASE_CURRENCY, SITE_LOCALE_CURRENCIES } from '@/shared/i18n/siteCurrencies';

import { createExchangeRatesProvider } from './exchangeRatesProvider';
import type { ExchangeRatesProviderName } from './exchangeRatesProviderNames';

const logger = createLogger('exchange-rates');

// `undefined` = feature off (EXCHANGE_RATES_PROVIDER=none): no job, no conversion on the site.
export function createReservadaExchangeRates(params: { readonly database: Database; readonly providerName: ExchangeRatesProviderName; readonly now?: () => Date }): ExchangeRatesModule | undefined {
  const provider = createExchangeRatesProvider(params.providerName);
  if (!provider) return undefined;
  return createExchangeRatesModule({
    db: params.database, base: PRICE_BASE_CURRENCY, localeCurrencies: SITE_LOCALE_CURRENCIES, provider,
    ...(params.now ? { now: params.now } : {}),
    logger: { debug: (message, meta) => logger.debug(message, meta), info: (message, meta) => logger.info(message, meta), warn: (message, meta) => logger.warn(message, meta), error: (message, meta) => logger.error(message, meta) },
  });
}
