// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { onCallContactSchema } from '@/modules/tenants/tenants.routes';

import type { OnCallService } from './onCall.service';

const TAG = 'Robô';
const permission = PERMISSION.BOT_MANAGE;

export function buildOnCallRoutes({ onCall }: { readonly onCall: OnCallService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/bot/on-call', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Contato de plantão para hóspedes fora do horário',
      handler: async (context) => ({ data: await onCall.view(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/bot/on-call', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Salvar o contato de plantão (telefone brasileiro com DDD)',
      bodySchema: onCallContactSchema,
      handler: async (context) => ({ data: await onCall.update({ ...actorOf(context), contact: { isEnabled: context.body.isEnabled, phone: context.body.phone, label: context.body.label ?? '' } }) }),
    }),
  ];
}
