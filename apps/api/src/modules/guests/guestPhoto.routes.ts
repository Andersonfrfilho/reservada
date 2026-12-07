// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { MAXIMUM_PHOTO_BYTES, PhotoTooLargeError } from '@/modules/catalog/productImages';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import type { GuestPhotoService } from './guestPhoto.service';

const TAG = 'Público';
const uploadLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const PATH = '/v1/public/:slug/guests/me/photo';

export type GuestPhotoRoutesDependencies = {
  readonly photos: GuestPhotoService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<{ readonly tenantId: string; readonly guestId: string }>;
};

export function buildGuestPhotoRoutes({ photos, guestOf }: GuestPhotoRoutesDependencies): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Foto de perfil do hóspede (só para ele, com a sessão; nunca em cache compartilhado)',
      handler: async (context) => {
        const media = await photos.read(await guestOf(context));
        if (!media) throw new NotFoundError('Foto');
        const etag = `"${createHash('sha256').update(media.bytes).digest('hex').slice(0, 32)}"`;
        const headers = { etag, 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff', 'content-type': media.mime, vary: 'Cookie' };
        if (context.request.headers.get('if-none-match') === etag) return { response: new Response(null, { status: 304, headers }) };
        return { response: new Response(new Uint8Array(media.bytes), { headers }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, multipart: true, summary: 'Enviar ou trocar a foto de perfil (PNG, JPEG ou WebP, até 2 MB)',
      handler: async (context) => {
        const principal = await guestOf(context);
        uploadLimiter.consume(`${context.ip}:${principal.guestId}`);
        const file = context.formData?.get('file');
        if (!file || typeof file === 'string') throw new ValidationError('Envie a foto no campo "file"');
        if (file.size > MAXIMUM_PHOTO_BYTES) throw new PhotoTooLargeError();
        return { data: await photos.replace({ ...principal, bytes: new Uint8Array(await file.arrayBuffer()), ip: context.ip }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Remover a foto de perfil',
      handler: async (context) => ({ data: await photos.remove({ ...(await guestOf(context)), ip: context.ip }) }),
    }),
  ];
}
