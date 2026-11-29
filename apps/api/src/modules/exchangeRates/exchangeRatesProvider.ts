// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createDefaultRateProvider, createFakeRateProvider } from '@adatechnology/exchange-rates-module';
import type { ExchangeRateProviderPort } from '@adatechnology/exchange-rates-contracts';

import type { ExchangeRatesProviderName } from './exchangeRatesProviderNames';

const FAKE_RATES = { USD: 5.32, EUR: 6.2, CNY: 0.75 } as const;

export function createExchangeRatesProvider(name: ExchangeRatesProviderName): ExchangeRateProviderPort | undefined {
  if (name === 'bcb') return createDefaultRateProvider();
  return name === 'fake' ? createFakeRateProvider({ rates: FAKE_RATES }) : undefined;
}
