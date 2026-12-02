// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { PackageOfferService } from './packageOffer.service';

export function buildPackageOfferRoutes(params: { readonly packageOfferService: PackageOfferService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/conversations/:id/package-offer', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CONVERSATIONS_MANAGE, tag: 'Conversas',
      summary: 'Pacotes da conversa (os que cabem nas datas e no grupo primeiro) e a mensagem pronta com os escolhidos',
      // `ids`: the packages the team picked, comma separated; absent = the ones that fit.
      querySchema: z.object({ ids: z.string().max(4000).optional() }),
      handler: async (context) => ({ data: await params.packageOfferService.build({
        tenantId: actorOf(context).tenantId, conversationId: context.params['id'] ?? '',
        packageIds: context.query.ids === undefined ? undefined : context.query.ids.split(',').map((id) => id.trim()).filter(Boolean),
      }) }),
    }),
  ];
}
