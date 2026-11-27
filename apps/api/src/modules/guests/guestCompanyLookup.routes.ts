// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { ReservationBillingService } from '@/modules/reservations/reservationBilling.service';
import { ValidationError } from '@/shared/errors/AppError';
import { BRAZILIAN_DOCUMENT_KIND, detectBrazilianDocumentKind, formatBrazilianDocument, isValidBrazilianDocument, normalizeBrazilianDocument } from '@/shared/text/brazilianDocuments';

const TAG = 'Público';
const INVALID_CNPJ_MESSAGE = 'Informe um CNPJ válido';
// Every lookup can reach a third-party API: tight per IP.
const lookupLimiter = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });

export function buildGuestCompanyLookupRoutes(dependencies: { readonly billingService: ReservationBillingService }): RouteDefinition[] {
  const { billingService } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/company-lookup/:cnpj', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Consultar o CNPJ de uma empresa (reserva em nome da empresa)',
      handler: async (context) => {
        const raw = context.params['cnpj'] ?? '';
        if (detectBrazilianDocumentKind(raw) !== BRAZILIAN_DOCUMENT_KIND.CNPJ || !isValidBrazilianDocument(raw)) throw new ValidationError(INVALID_CNPJ_MESSAGE, [{ path: 'cnpj', message: INVALID_CNPJ_MESSAGE }]);
        lookupLimiter.consume(context.ip);
        const cnpj = normalizeBrazilianDocument(raw);
        const result = await billingService.lookup(cnpj);
        if (result.status === 'unavailable') return { data: { status: 'unavailable', cnpj, cnpjFormatted: formatBrazilianDocument(cnpj) } };
        const { company } = result;
        return { data: { status: 'found', cnpjFormatted: formatBrazilianDocument(cnpj), ...company } };
      },
    }),
  ];
}
