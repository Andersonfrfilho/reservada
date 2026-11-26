// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { addDaysToIso, isValidIsoDate } from '@/shared/time/dates';

import type { ReservationsService } from './reservations.service';

const TAG = 'Público';
const AVAILABILITY_CACHE_SECONDS = 30;
const MAXIMUM_RANGE_DAYS = 400;
// Read-only and cheap, but public: a flood guard per IP, far looser than the write routes.
const availabilityLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });

const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');

const rangeQuerySchema = z.object({ from: isoDate, to: isoDate }).refine(
  ({ from, to }) => from < to && to <= addDaysToIso({ isoDate: from, days: MAXIMUM_RANGE_DAYS }),
  { message: 'Informe um período de até 13 meses (from antes de to)' },
);

export type AvailabilityRoutesDependencies = {
  readonly reservationsService: ReservationsService;
  readonly tenantsService: TenantsService;
};

function jsonResponse(data: unknown): { response: Response } {
  return { response: new Response(JSON.stringify({ data }), { headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': `public, max-age=${AVAILABILITY_CACHE_SECONDS}`,
  } }) };
}

// Public and tenant-scoped; exposes only which nights are held by confirmed reservations: no names, codes or contacts.
export function buildAvailabilityRoutes(dependencies: AvailabilityRoutesDependencies): RouteDefinition[] {
  const { reservationsService, tenantsService } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/packages/:packageId/booked-dates', auth: ROUTE_AUTH.PUBLIC, tag: TAG,
      summary: 'Noites ocupadas de um pacote (reservas confirmadas)', querySchema: rangeQuerySchema,
      handler: async (context) => {
        availabilityLimiter.consume(context.ip);
        const packageId = z.string().uuid().safeParse(context.params['packageId']);
        if (!packageId.success) return jsonResponse({ packageId: '', ranges: [] });
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const ranges = await reservationsService.listBookedRanges({ tenantId: tenant.id, packageId: packageId.data, ...context.query });
        return jsonResponse({ packageId: packageId.data, ranges: ranges.map(({ from, to }) => ({ from, to })) });
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/occupied-packages', auth: ROUTE_AUTH.PUBLIC, tag: TAG,
      summary: 'Pacotes ocupados em um período (reservas confirmadas)', querySchema: rangeQuerySchema,
      handler: async (context) => {
        availabilityLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const ranges = await reservationsService.listBookedRanges({ tenantId: tenant.id, ...context.query });
        return jsonResponse({ packageIds: [...new Set(ranges.map((range) => range.packageId))] });
      },
    }),
  ];
}
