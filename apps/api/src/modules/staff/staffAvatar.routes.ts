// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { MAXIMUM_PHOTO_BYTES } from '@/modules/catalog/productImages';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { PERMISSION } from './shared/permissions.constant';
import { STAFF_AVATAR_PATH, StaffAvatarStorage } from './staffAvatarStorage';
import { actorOf } from './staff.routes';
import type { StaffUsersService } from './staffUsers.service';

const TAG = 'Equipe';
const AVATAR_CACHE_SECONDS = 600;

async function readUploadedPhoto(context: RequestContext<unknown, unknown>): Promise<Uint8Array> {
  const file = context.formData?.get('file');
  if (!file || typeof file === 'string') throw new ValidationError('Envie a foto no campo "file"');
  if (file.size > MAXIMUM_PHOTO_BYTES) throw new ValidationError('A foto pode ter no máximo 2 MB');
  return new Uint8Array(await file.arrayBuffer());
}

export function buildStaffAvatarRoutes(params: { readonly database: Database; readonly staffUsersService: StaffUsersService }): RouteDefinition[] {
  const { staffUsersService } = params;
  const storage = new StaffAvatarStorage(params.database, environment.JWT_SECRET);
  return [
    // Public on purpose: an <img> cannot send the bearer token. The signature (HMAC over id + expiry) is the credential.
    defineRoute({
      method: 'GET', path: `${STAFF_AVATAR_PATH}/:key`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Foto de um usuário (URL assinada, vida curta)',
      querySchema: z.object({ expires: z.coerce.number().int().positive(), signature: z.string().length(64) }),
      handler: async (context) => {
        const key = z.string().uuid().safeParse(context.params['key']);
        const media = key.success ? await storage.read({ key: key.data, ...context.query }) : undefined;
        if (!media) throw new NotFoundError('Foto');
        return { response: new Response(new Uint8Array(media.bytes), { headers: {
          'content-type': media.mime, 'x-content-type-options': 'nosniff', 'cache-control': `private, max-age=${AVATAR_CACHE_SECONDS}`,
          'cross-origin-resource-policy': 'same-origin',
        } }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/staff/:id/avatar', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.STAFF_MANAGE, tag: TAG, multipart: true,
      summary: 'Trocar a foto de um usuário',
      handler: async (context) => ({ data: await staffUsersService.setAvatar({ ...actorOf(context), staffId: context.params['id'] ?? '', bytes: await readUploadedPhoto(context) }) }),
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/staff/:id/avatar', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.STAFF_MANAGE, tag: TAG, summary: 'Remover a foto de um usuário',
      handler: async (context) => ({ data: await staffUsersService.removeAvatar({ ...actorOf(context), staffId: context.params['id'] ?? '' }) }),
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/me/avatar', auth: ROUTE_AUTH.STAFF, tag: TAG, summary: 'Remover a própria foto',
      handler: async (context) => {
        const actor = actorOf(context);
        return { data: await staffUsersService.removeAvatar({ ...actor, staffId: actor.actorId }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/me/avatar', auth: ROUTE_AUTH.STAFF, tag: TAG, multipart: true, summary: 'Trocar a própria foto',
      handler: async (context) => {
        const actor = actorOf(context);
        return { data: await staffUsersService.setAvatar({ ...actor, staffId: actor.actorId, bytes: await readUploadedPhoto(context) }) };
      },
    }),
  ];
}
