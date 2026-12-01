// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { MAXIMUM_FLOW_TIMEOUT_MINUTES } from './flowTimeout';
import type { FlowTimeoutService } from './flowTimeout.service';

const TAG = 'Robô';
const permission = PERMISSION.BOT_MANAGE;
const flowTimeoutSchema = z.object({ minutes: z.number().int().min(0).max(MAXIMUM_FLOW_TIMEOUT_MINUTES), sendsClosingMessage: z.boolean().default(true) });

export function buildFlowTimeoutRoutes({ flowTimeout }: { readonly flowTimeout: FlowTimeoutService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/bot/flow-timeout', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Tempo para a conversa parada num fluxo do robô recomeçar do início',
      handler: async (context) => ({ data: await flowTimeout.view(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/bot/flow-timeout', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Salvar o tempo, em minutos (0 = nunca expira), e se o robô manda a mensagem de encerramento',
      bodySchema: flowTimeoutSchema,
      handler: async (context) => ({ data: await flowTimeout.update({ ...actorOf(context), minutes: context.body.minutes, sendsClosingMessage: context.body.sendsClosingMessage }) }),
    }),
  ];
}
