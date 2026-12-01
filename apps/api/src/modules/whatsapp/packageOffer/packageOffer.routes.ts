// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { PackageOfferService } from './packageOffer.service';

export function buildPackageOfferRoutes(params: { readonly packageOfferService: PackageOfferService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/conversations/:id/package-offer', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CONVERSATIONS_MANAGE, tag: 'Conversas',
      summary: 'Pacotes que cabem nas datas e no grupo da conversa, com a mensagem pronta para enviar',
      handler: async (context) => ({ data: await params.packageOfferService.build({ tenantId: actorOf(context).tenantId, conversationId: context.params['id'] ?? '' }) }),
    }),
  ];
}
