// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { bookingRulesSchema, resolveBookingRules } from '@/shared/booking/bookingRules.schema';

const PATH = '/v1/company/booking-rules';
const TAG = 'Empresa';

export type BookingRulesRoutesDependencies = { readonly tenantsService: TenantsService };

// Payment and booking rules of the paid pre-reservation: owner only, always for the tenant of the token.
export function buildBookingRulesRoutes(dependencies: BookingRulesRoutesDependencies): RouteDefinition[] {
  const { tenantsService } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Regras de reserva e pagamento da empresa (padrões aplicados)',
      handler: async (context) => ({ data: resolveBookingRules((await tenantsService.getSiteSettings(actorOf(context).tenantId)).bookingRules) }),
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Gravar as regras de reserva e pagamento da empresa',
      bodySchema: bookingRulesSchema,
      handler: async (context) => {
        const settings = await tenantsService.mutateSiteSettings({
          ...actorOf(context), auditAction: AUDIT_ACTION.COMPANY_BOOKING_RULES_CHANGED,
          mutate: async (current) => ({ ...current, bookingRules: context.body }),
          describeChange: ({ before, after }) => ({ before: resolveBookingRules(before.bookingRules), after: resolveBookingRules(after.bookingRules) }),
        });
        return { data: resolveBookingRules(settings.bookingRules) };
      },
    }),
  ];
}
