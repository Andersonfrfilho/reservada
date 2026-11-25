// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { ORDER_STATUSES, type AdvanceOrdersService } from './advanceOrders.service';
import { MAXIMUM_PHOTO_BYTES, PhotoTooLargeError, type MenuItemsService } from './menuItems.service';
import type { PackagesService } from './packages.service';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PHOTO_CACHE_SECONDS = 86_400;

const menuItemSchema = z.object({
  category: z.string().trim().min(1, 'Informe a categoria').max(60),
  name: z.string().trim().min(1, 'Informe o nome').max(120),
  description: z.string().trim().max(1000).default(''),
  priceCents: z.number().int().min(0).max(100_000_000),
  isAvailable: z.boolean().default(true),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'Escolha pelo menos um dia').max(7),
  serveFrom: z.string().regex(TIME_PATTERN, 'Horário inválido').nullable().default(null),
  serveUntil: z.string().regex(TIME_PATTERN, 'Horário inválido').nullable().default(null),
  position: z.number().int().min(0).max(10_000).default(0),
}).refine((value) => (value.serveFrom === null) === (value.serveUntil === null), { message: 'Informe início e fim do horário', path: ['serveUntil'] })
  .refine((value) => !value.serveFrom || !value.serveUntil || value.serveFrom < value.serveUntil, { message: 'O fim precisa ser depois do início', path: ['serveUntil'] });

const packageSchema = z.object({
  category: z.enum(['lodging', 'event']),
  name: z.string().trim().min(1, 'Informe o nome').max(120),
  priceCents: z.number().int().min(0).max(1_000_000_000).nullable(),
  priceNote: z.string().trim().max(120).default(''),
  includes: z.string().trim().max(2000).default(''),
  capacity: z.string().trim().max(80).default(''),
  notes: z.string().trim().max(1000).default(''),
  position: z.number().int().min(0).max(10_000).default(0),
  isPaused: z.boolean().default(false),
});

export type CatalogRoutesDependencies = {
  readonly menuItemsService: MenuItemsService;
  readonly packagesService: PackagesService;
  readonly advanceOrdersService: AdvanceOrdersService;
};

export function buildCatalogRoutes(dependencies: CatalogRoutesDependencies): RouteDefinition[] {
  return [...buildMenuRoutes(dependencies), ...buildPackageRoutes(dependencies), ...buildOrderRoutes(dependencies)];
}

function buildMenuRoutes({ menuItemsService }: CatalogRoutesDependencies): RouteDefinition[] {
  const TAG = 'Cardápio';
  const itemId = (params: Readonly<Record<string, string>>): string => params['id'] ?? '';
  return [
    defineRoute({
      method: 'GET', path: '/v1/menu-items', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_READ, tag: TAG, summary: 'Listar cardápio',
      handler: async (context) => ({ data: await menuItemsService.list({ tenantId: actorOf(context).tenantId }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/menu-items', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Criar item',
      bodySchema: menuItemSchema,
      handler: async (context) => ({ status: 201, data: await menuItemsService.create({ ...actorOf(context), input: context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/menu-items/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Alterar item',
      bodySchema: menuItemSchema,
      handler: async (context) => ({ data: await menuItemsService.update({ ...actorOf(context), menuItemId: itemId(context.params), input: context.body }) }),
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/menu-items/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Excluir item',
      handler: async (context) => {
        await menuItemsService.remove({ tenantId: actorOf(context).tenantId, menuItemId: itemId(context.params) });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/menu-items/:id/photo', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Enviar foto',
      multipart: true,
      handler: async (context) => {
        const photo = context.formData?.get('photo');
        if (!photo || typeof photo === 'string') throw new ValidationError('Envie a foto no campo "photo"');
        if (photo.size > MAXIMUM_PHOTO_BYTES) throw new PhotoTooLargeError();
        const bytes = new Uint8Array(await photo.arrayBuffer());
        return { data: await menuItemsService.setPhoto({ tenantId: actorOf(context).tenantId, menuItemId: itemId(context.params), bytes }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/menu-items/:id/photo', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Remover foto',
      handler: async (context) => ({ data: await menuItemsService.removePhoto({ tenantId: actorOf(context).tenantId, menuItemId: itemId(context.params) }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/menu-items/:id/photo', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Foto pública do item',
      handler: async (context) => {
        const photo = await menuItemsService.getPhoto(itemId(context.params));
        if (!photo) throw new NotFoundError('Foto');
        return { response: new Response(new Uint8Array(photo.bytes), { headers: { 'content-type': photo.mime, 'cache-control': `public, max-age=${PHOTO_CACHE_SECONDS}` } }) };
      },
    }),
  ];
}

function buildPackageRoutes({ packagesService }: CatalogRoutesDependencies): RouteDefinition[] {
  const TAG = 'Pacotes';
  return [
    defineRoute({
      method: 'GET', path: '/v1/packages', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_READ, tag: TAG, summary: 'Listar pacotes',
      handler: async (context) => ({ data: await packagesService.list({ tenantId: actorOf(context).tenantId }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/packages', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Criar pacote',
      bodySchema: packageSchema,
      handler: async (context) => ({ status: 201, data: await packagesService.create({ ...actorOf(context), input: context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/packages/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Alterar pacote',
      bodySchema: packageSchema,
      handler: async (context) => ({ data: await packagesService.update({ ...actorOf(context), packageId: context.params['id'] ?? '', input: context.body }) }),
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/packages/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Excluir pacote',
      handler: async (context) => {
        await packagesService.remove({ tenantId: actorOf(context).tenantId, packageId: context.params['id'] ?? '' });
        return { status: 204 };
      },
    }),
  ];
}

function buildOrderRoutes({ advanceOrdersService }: CatalogRoutesDependencies): RouteDefinition[] {
  const TAG = 'Pedidos antecipados';
  return [
    defineRoute({
      method: 'GET', path: '/v1/orders', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.ORDERS_MANAGE, tag: TAG, summary: 'Listar pedidos',
      querySchema: z.object({ status: z.enum(ORDER_STATUSES).optional(), date: z.string().regex(DATE_PATTERN).optional() }),
      handler: async (context) => ({ data: await advanceOrdersService.list({ tenantId: actorOf(context).tenantId, ...context.query }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/orders/:id/status', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.ORDERS_MANAGE, tag: TAG, summary: 'Mudar status do pedido',
      bodySchema: z.object({ status: z.enum(ORDER_STATUSES) }),
      handler: async (context) => ({ data: await advanceOrdersService.setStatus({ ...actorOf(context), orderId: context.params['id'] ?? '', status: context.body.status }) }),
    }),
  ];
}
