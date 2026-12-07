// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { IntegrationsOverviewService } from './integrationsOverview.service';

// One read for the whole screen: payment account, Beds24 connection and each product's portals. Metadata only, scoped to the caller's company.
export function buildIntegrationsRoutes({ overview }: { readonly overview: IntegrationsOverviewService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/integrations/overview', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Integrações',
      summary: 'Pagamento (Stripe), Beds24 e o estado de cada produto nos portais (nunca devolve chave, token nem segredo)',
      handler: async (context) => ({ data: await overview.getOverview(actorOf(context).tenantId) }),
    }),
  ];
}
