// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { MAXIMUM_PHOTO_BYTES } from '@/modules/catalog/productImages';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { parseImageEdit } from './imageEdit.schema';
import { PHOTO_KINDS, isPhotoKind, type PhotoKind, type SitePhotosService } from './sitePhotos.service';

const TAG = 'Fotos do site';

function kindOf(context: { readonly params: Readonly<Record<string, string>> }): PhotoKind {
  const kind = context.params['kind'] ?? '';
  if (!isPhotoKind(kind)) throw new NotFoundError('Área de fotos');
  return kind;
}

export function buildPhotosRoutes({ sitePhotosService }: { readonly sitePhotosService: SitePhotosService }): RouteDefinition[] {
  const permission = PERMISSION.SETTINGS_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: '/v1/settings/photos', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Fotos da vitrine (hero) e da galeria',
      handler: async (context) => ({ data: await sitePhotosService.list(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/settings/photos/:kind', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, multipart: true,
      summary: 'Enviar foto (kind: hero, gallery, restaurant ou common)',
      handler: async (context) => {
        const kind = kindOf(context);
        const file = context.formData?.get('file');
        if (!file || typeof file === 'string') throw new ValidationError('Envie a foto no campo "file"');
        if (file.size > MAXIMUM_PHOTO_BYTES) throw new ValidationError('A foto pode ter no máximo 2 MB');
        return { status: 201, data: await sitePhotosService.add({ ...actorOf(context), kind, bytes: new Uint8Array(await file.arrayBuffer()) }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/settings/photos/:kind/:id/versions', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, multipart: true,
      summary: 'Salvar uma versão editada da foto (a original fica guardada)',
      handler: async (context) => {
        const kind = kindOf(context);
        const file = context.formData?.get('file');
        if (!file || typeof file === 'string') throw new ValidationError('Envie a foto editada no campo "file"');
        if (file.size > MAXIMUM_PHOTO_BYTES) throw new ValidationError('A foto pode ter no máximo 2 MB');
        const edit = parseImageEdit(context.formData?.get('edit'));
        return { status: 201, data: await sitePhotosService.addVersion({ ...actorOf(context), kind, assetId: context.params['id'] ?? '', bytes: new Uint8Array(await file.arrayBuffer()), edit }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/settings/photos/:kind/:id/revert', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Voltar a foto para a versão original',
      handler: async (context) => ({ data: await sitePhotosService.revertToOriginal({ ...actorOf(context), kind: kindOf(context), assetId: context.params['id'] ?? '' }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/settings/photos/:kind', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Reordenar as fotos de uma área',
      bodySchema: z.object({ ids: z.array(z.string().uuid()).max(50) }),
      handler: async (context) => ({ data: await sitePhotosService.reorder({ ...actorOf(context), kind: kindOf(context), ids: context.body.ids }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/settings/photos/:kind/remove', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Remover várias fotos de uma área',
      bodySchema: z.object({ ids: z.array(z.string().uuid()).min(1).max(50) }),
      handler: async (context) => ({ data: await sitePhotosService.removeMany({ ...actorOf(context), kind: kindOf(context), mediaIds: context.body.ids }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/settings/photos/:kind/move', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Mover fotos para outra área (abertura, galeria, restaurante ou fotos comuns)',
      bodySchema: z.object({ ids: z.array(z.string().uuid()).min(1).max(50), to: z.enum(PHOTO_KINDS) }),
      handler: async (context) => ({ data: await sitePhotosService.move({ ...actorOf(context), kind: kindOf(context), to: context.body.to, mediaIds: context.body.ids }) }),
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/settings/photos/:kind/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Remover uma foto',
      handler: async (context) => ({ data: await sitePhotosService.remove({ ...actorOf(context), kind: kindOf(context), mediaId: context.params['id'] ?? '' }) }),
    }),
  ];
}
