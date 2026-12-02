// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { ValidationError } from '@/shared/errors/AppError';

import type { AttributionsService } from './attributions.service';

const TAG = 'Público';
const MAXIMUM_VALUE_LENGTH = 200;
// A visit asks for its code once per session; this is only a flood guard.
const attributionLimiter = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });

const valueSchema = z.string().trim().max(MAXIMUM_VALUE_LENGTH).optional();
const TRACKED_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'gbraid', 'wbraid', 'fbclid'] as const;

export const attributionBodySchema = z.object({
  utm_source: valueSchema, utm_medium: valueSchema, utm_campaign: valueSchema, utm_term: valueSchema, utm_content: valueSchema,
  gclid: valueSchema, gbraid: valueSchema, wbraid: valueSchema, fbclid: valueSchema, landingPath: valueSchema,
});

export function buildAttributionRoutes(dependencies: { readonly attributions: AttributionsService; readonly tenantsService: TenantsService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/attributions', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Código curto da origem da visita (anúncio, campanha)',
      bodySchema: attributionBodySchema,
      handler: async (context) => {
        attributionLimiter.consume(context.ip);
        const tenant = await dependencies.tenantsService.findBySlug(context.params['slug'] ?? '');
        if (!TRACKED_FIELDS.some((field) => (context.body[field] ?? '') !== '')) throw new ValidationError('Nenhum parâmetro de origem informado');
        const { code } = await dependencies.attributions.createFromSite({ tenantId: tenant.id, fields: context.body });
        return { status: 201, data: { code } };
      },
    }),
  ];
}
