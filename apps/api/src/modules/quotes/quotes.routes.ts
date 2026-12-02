// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { QUOTE_CHANNEL } from '@/shared/booking/paymentTerms';
import { isValidIsoDate } from '@/shared/time/dates';

import { QUOTE_RATE_LIMIT, QUOTE_TAG } from './quote.constant';
import type { QuoteService } from './quoteStay.service';

const MAXIMUM_PARTY_MEMBERS = 40;
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');
const quoteLimiter = createRateLimiter(QUOTE_RATE_LIMIT);

// No price, channel or company field: the price is computed here, the channel is the site, the company comes from the slug.
const quoteBodySchema = z.object({
  packageId: z.string().min(1, 'Escolha o pacote').max(80),
  checkIn: isoDate,
  checkOut: isoDate.nullable().default(null),
  adults: z.number().int('Use um número inteiro').min(1, 'Informe ao menos um adulto').max(MAXIMUM_PARTY_MEMBERS),
  childrenAges: z.array(z.number().int().min(0, 'Idade inválida').max(17, 'Criança tem até 17 anos')).max(MAXIMUM_PARTY_MEMBERS).default([]),
  hasPet: z.boolean().optional(),
  priceOptionKey: z.string().max(40).nullable().optional(),
  couponCode: z.string().trim().max(40).nullable().optional(),
});

export function buildQuotesRoutes(dependencies: { readonly quotes: Pick<QuoteService, 'quoteStay'>; readonly tenantsService: TenantsService }): RouteDefinition[] {
  const { quotes, tenantsService } = dependencies;
  return [
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/quotes', auth: ROUTE_AUTH.PUBLIC, tag: QUOTE_TAG, summary: 'Cotar uma estadia (diárias, feriados, cupom, sinal e saldo)',
      bodySchema: quoteBodySchema,
      handler: async (context) => {
        quoteLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const { priceOptionKey, couponCode, hasPet, ...body } = context.body;
        return {
          data: await quotes.quoteStay({
            tenantId: tenant.id, channel: QUOTE_CHANNEL.SITE, ...body, hasPet, priceOptionKey, couponCode,
          }),
        };
      },
    }),
  ];
}
