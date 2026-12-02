// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const EXCHANGE_RATES_PROVIDER_NAMES = ['bcb', 'fake', 'none'] as const;
export type ExchangeRatesProviderName = (typeof EXCHANGE_RATES_PROVIDER_NAMES)[number];
