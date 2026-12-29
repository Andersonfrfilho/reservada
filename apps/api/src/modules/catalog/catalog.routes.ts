// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { csvEnumList, sortFields } from '@/shared/http/listQuery';
import { withDateRange } from '@/shared/time/dateRangeQuery';

import { ORDER_CHANNELS, ORDER_STATUSES, type AdvanceOrdersService } from './advanceOrders.service';
import type { PackagesService } from './packages.service';
import { toJpegWhenAsked } from '@/modules/media/jpegVariant';
import { MAXIMUM_PHOTO_BYTES, PRODUCT_IMAGE_PATH, PhotoTooLargeError, type ProductImagesStore } from './productImages';

const UUID_PATTERN = /^[0-9a-f-]{36}$/;
const PHOTO_CACHE_SECONDS = 86_400;

export type CatalogRoutesDependencies = {
  readonly advanceOrdersService: AdvanceOrdersService;
  readonly packagesService: PackagesService;
  readonly productImages: ProductImagesStore;
};

// Products, catalogs and sections are served by catalog-module's own routes (mounted in app.ts); here only the
// photo store for products-ui and the advance orders, which are Reservada product logic.
export function buildCatalogRoutes(dependencies: CatalogRoutesDependencies): RouteDefinition[] {
  return [...buildImageRoutes(dependencies), ...buildOrderRoutes(dependencies), defineRoute({
    method: 'GET', path: '/v1/packages', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: 'Pacotes',
    summary: 'Pacotes ativos (para o pedido de reserva no painel)',
    handler: async (context) => ({ data: await dependencies.packagesService.list({ tenantId: actorOf(context).tenantId, onlyActive: true }) }),
  })];
}

function buildImageRoutes({ productImages }: CatalogRoutesDependencies): RouteDefinition[] {
  const TAG = 'Fotos do catálogo';
  return [
    defineRoute({
      method: 'POST', path: '/v1/catalog/images', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG, summary: 'Enviar foto de produto',
      multipart: true,
      handler: async (context) => {
        const photo = context.formData?.get('file');
        if (!photo || typeof photo === 'string') throw new ValidationError('Envie a foto no campo "file"');
        if (photo.size > MAXIMUM_PHOTO_BYTES) throw new PhotoTooLargeError();
        return { status: 201, data: await productImages.save({ tenantId: actorOf(context).tenantId, bytes: new Uint8Array(await photo.arrayBuffer()) }) };
      },
    }),
    defineRoute({
      method: 'GET', path: `${PRODUCT_IMAGE_PATH}/:id`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Foto pública de produto',
      handler: async (context) => {
        const imageId = context.params['id'] ?? '';
        const photo = UUID_PATTERN.test(imageId) ? await productImages.find(imageId) : undefined;
        if (!photo) throw new NotFoundError('Foto');
        const picture = await toJpegWhenAsked({ requestUrl: context.request.url, picture: { bytes: photo.bytes, mime: photo.mime } });
        return { response: new Response(new Uint8Array(picture.bytes), { headers: { 'content-type': picture.mime, 'x-content-type-options': 'nosniff', 'cache-control': `public, max-age=${PHOTO_CACHE_SECONDS}` } }) };
      },
    }),
  ];
}

function buildOrderRoutes({ advanceOrdersService }: CatalogRoutesDependencies): RouteDefinition[] {
  const TAG = 'Pedidos antecipados';
  return [
    defineRoute({
      method: 'GET', path: '/v1/orders', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.ORDERS_MANAGE, tag: TAG, summary: 'Listar pedidos',
      querySchema: withDateRange({ status: csvEnumList(ORDER_STATUSES), channel: csvEnumList(ORDER_CHANNELS), search: z.string().max(100).optional(), ...sortFields(['code', 'customerName', 'scheduledFor', 'people', 'totalCents', 'channel', 'status']), page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(20) }),
      handler: async (context) => {
        const { items, total } = await advanceOrdersService.list({ tenantId: actorOf(context).tenantId, ...context.query });
        return { data: items, pagination: { total, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/orders/:id/status', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.ORDERS_MANAGE, tag: TAG, summary: 'Mudar status do pedido',
      bodySchema: z.object({ status: z.enum(ORDER_STATUSES) }),
      handler: async (context) => ({ data: await advanceOrdersService.setStatus({ ...actorOf(context), orderId: context.params['id'] ?? '', status: context.body.status }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/orders/:id/prepare', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.ORDERS_MANAGE, tag: TAG, summary: 'Confirmar preparo e registrar consumo',
      handler: async (context) => {
        const orderId = z.string().uuid().safeParse(context.params['id']);
        if (!orderId.success) throw new NotFoundError('Pedido');
        return { data: await advanceOrdersService.confirmPreparation({ ...actorOf(context), orderId: orderId.data }) };
      },
    }),
  ];
}
