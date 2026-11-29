// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ExchangeRatesModule } from '@adatechnology/exchange-rates-module';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { PRICE_BASE_CURRENCY } from '@/shared/i18n/siteCurrencies';

const PUBLIC_CACHE_SECONDS = 3600;
const publicLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });

export type ExchangeRatesRoutesDependencies = {
  readonly exchangeRates: ExchangeRatesModule | undefined;
  readonly tenantsService: TenantsService;
};

// Rates are global, but the path keeps the company slug like every public route; with the feature off the answer is simply "no rates".
export function buildExchangeRatesRoutes(dependencies: ExchangeRatesRoutesDependencies): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/exchange-rates', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Cotações para mostrar o preço também na moeda do visitante',
      handler: async (context) => {
        publicLimiter.consume(context.ip);
        await dependencies.tenantsService.findBySlug(context.params['slug'] ?? '');
        const data = (await dependencies.exchangeRates?.service.getSnapshot()) ?? { base: PRICE_BASE_CURRENCY, rates: {} };
        return { response: new Response(JSON.stringify({ data }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${PUBLIC_CACHE_SECONDS}` } }) };
      },
    }),
  ];
}
