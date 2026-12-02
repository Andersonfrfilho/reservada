// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { LocaleCurrencyMap } from '@adatechnology/exchange-rates-contracts';

// Prices are charged in reais; every other site language also sees the approximate amount in this currency (Portuguese: nothing extra).
export const PRICE_BASE_CURRENCY = 'BRL';
export const SITE_LOCALE_CURRENCIES: LocaleCurrencyMap = { en: 'USD', es: 'EUR', 'zh-CN': 'CNY' };
