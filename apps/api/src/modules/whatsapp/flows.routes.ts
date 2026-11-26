// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { flowGraphNodesSchema, type FlowGraphData } from '@adatechnology/meta-whatsapp-contracts';
import { InvalidFlowGraphError, OptimisticLockError } from '@adatechnology/meta-whatsapp-module';
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';

import { FlowVersionConflictError, InvalidFlowGraphPayloadError } from './whatsapp.errors';
import type { WhatsAppModule } from './whatsappModule';

const TAG = 'Fluxos do robô';
const KEY_PATTERN = /^[a-z0-9_-]{1,60}$/;

const saveFlowSchema = z.object({
  graph: z.object({
    key: z.string().regex(KEY_PATTERN),
    label: z.string().trim().min(1).max(120),
    startNodeId: z.string().min(1).max(120),
    version: z.number().int().min(0),
    nodes: z.record(z.string(), z.unknown()),
  }),
  expectedVersion: z.number().int().min(0),
});

// The graph routes the editor of `@adatechnology/conversations-ui/flows` reads and saves. Creating and deleting
// flows stays out: the bot's actions and providers are wired to the seeded keys (`starterFlows.ts`).
export function buildFlowsRoutes({ whatsapp }: { readonly whatsapp: WhatsAppModule }): RouteDefinition[] {
  const permission = PERMISSION.BOT_MANAGE;
  const flows = () => {
    const module = whatsapp.module.flows;
    if (!module) throw new NotFoundError('Fluxos');
    return module;
  };
  const keyOf = (params: Readonly<Record<string, string>>): string => params['key'] ?? '';
  return [
    defineRoute({
      method: 'GET', path: '/v1/flows', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Listar os fluxos',
      handler: async (context) => ({ data: await flows().list.execute({ companyId: actorOf(context).tenantId }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/flows/live-positions', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conversas em cada nó',
      handler: async (context) => ({ data: await flows().livePositions.execute({ companyId: actorOf(context).tenantId }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/flows/:key', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Grafo do fluxo',
      handler: async (context) => {
        const graph = await flows().get.execute({ companyId: actorOf(context).tenantId, key: keyOf(context.params) });
        if (!graph) throw new NotFoundError('Fluxo');
        return { data: graph };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/flows/:key', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Salvar o fluxo (versão otimista)',
      bodySchema: saveFlowSchema,
      handler: async (context) => {
        const { graph, expectedVersion } = context.body;
        const nodes = flowGraphNodesSchema.safeParse(graph.nodes);
        if (!nodes.success || graph.key !== keyOf(context.params)) throw new InvalidFlowGraphPayloadError('O fluxo enviado não é válido.');
        const saved = await flows().save.execute({
          companyId: actorOf(context).tenantId, expectedVersion, graph: { ...graph, nodes: nodes.data } as FlowGraphData,
        }).catch((error: unknown) => {
          if (error instanceof OptimisticLockError) throw new FlowVersionConflictError();
          if (error instanceof InvalidFlowGraphError) throw new InvalidFlowGraphPayloadError(error.message);
          throw error;
        });
        return { data: saved };
      },
    }),
  ];
}
