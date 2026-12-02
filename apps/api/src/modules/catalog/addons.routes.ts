// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';

import { z } from 'zod';

import { addonRulesSchema } from './addonRules.schema';
import type { AddonsService } from './addons.service';

const TAG = 'Opcionais';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const addonBodySchema = z.object({
  groupName: z.string().trim().min(1, 'Escolha o grupo').max(80),
  name: z.string().trim().min(1, 'Informe o nome').max(160),
  description: z.string().trim().max(800).default(''),
  priceCents: z.number().int().min(0).max(100_000_000).nullable().default(null),
  priceNote: z.string().trim().max(120).default(''),
  position: z.number().int().min(0).max(1000).default(0),
  isPaused: z.boolean().default(false),
  rules: addonRulesSchema,
});

const groupNameSchema = z.object({ name: z.string().trim().min(1, 'Informe o nome do grupo').max(80) });

// A malformed id is a missing resource (404), never a server error.
function idOf(value: string | undefined): string {
  if (value === undefined || !UUID_PATTERN.test(value)) throw new NotFoundError('Opcional');
  return value;
}

export function buildAddonsRoutes(dependencies: { readonly addonsService: AddonsService }): RouteDefinition[] {
  const { addonsService } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/addons', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG,
      summary: 'Opcionais ativos (para a reserva feita no painel)',
      handler: async (context) => ({ data: await addonsService.list({ tenantId: actorOf(context).tenantId, onlyActive: true }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/addons', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Criar opcional (nome, grupo, valor, regras)',
      bodySchema: addonBodySchema,
      handler: async (context) => ({ status: 201, data: await addonsService.create({ tenantId: actorOf(context).tenantId, input: context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/addons/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Alterar opcional (nome, grupo, valor, regras)',
      bodySchema: addonBodySchema,
      handler: async (context) => {
        const addonId = idOf(context.params['id']);
        await addonsService.findById({ tenantId: actorOf(context).tenantId, addonId });
        await addonsService.update({ tenantId: actorOf(context).tenantId, addonId, input: context.body });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/addon-rules', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG,
      summary: 'Opcionais com regras (grupo, ocasiões, onde aparece, antecedência)',
      handler: async (context) => ({ data: await addonsService.list({ tenantId: actorOf(context).tenantId }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/addon-groups', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Grupos dos opcionais, na ordem da empresa',
      handler: async (context) => ({ data: await addonsService.groups(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/addon-groups', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Criar grupo de opcionais',
      bodySchema: groupNameSchema,
      handler: async (context) => ({ status: 201, data: await addonsService.createGroup({ tenantId: actorOf(context).tenantId, name: context.body.name }) }),
    }),
    defineRoute({
      method: 'PATCH', path: '/v1/addon-groups/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Renomear ou reordenar um grupo de opcionais',
      bodySchema: z.object({ name: groupNameSchema.shape.name.optional(), position: z.number().int().min(0).max(1000).optional() }),
      handler: async (context) => ({ data: await addonsService.updateGroup({ tenantId: actorOf(context).tenantId, groupId: idOf(context.params['id']), ...context.body }) }),
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/addon-groups/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Apagar grupo vazio de opcionais',
      handler: async (context) => ({ data: await addonsService.deleteGroup({ tenantId: actorOf(context).tenantId, groupId: idOf(context.params['id']) }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/addon-rules/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG,
      summary: 'Salvar as regras de um opcional', bodySchema: addonRulesSchema,
      handler: async (context) => {
        const addonId = idOf(context.params['id']);
        await addonsService.updateRules({ tenantId: actorOf(context).tenantId, addonId, rules: context.body });
        return { status: 204 };
      },
    }),
  ];
}
