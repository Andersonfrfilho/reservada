// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { ValidationError } from '@/shared/errors/AppError';

import type { PostalCodeLookupService } from './postalCodeLookup.service';

const TAG = 'Público';
const INVALID_POSTAL_CODE_MESSAGE = 'Informe um CEP válido';
// Every lookup can reach a third-party API: tight per IP.
const lookupLimiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });

export function buildPostalCodeLookupRoutes(dependencies: { readonly postalCodeLookup: PostalCodeLookupService }): RouteDefinition[] {
  const { postalCodeLookup } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/postal-code/:postalCode', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Buscar o endereço de um CEP (preenche o formulário do boleto)',
      handler: async (context) => {
        const postalCode = (context.params['postalCode'] ?? '').replace(/\D/g, '');
        if (postalCode.length !== 8) throw new ValidationError(INVALID_POSTAL_CODE_MESSAGE, [{ path: 'postalCode', message: INVALID_POSTAL_CODE_MESSAGE }]);
        lookupLimiter.consume(context.ip);
        const result = await postalCodeLookup.lookup(postalCode);
        return { data: result.status === 'found' ? { status: 'found', ...result.address } : { status: result.status } };
      },
    }),
  ];
}
