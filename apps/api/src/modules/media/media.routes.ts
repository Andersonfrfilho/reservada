// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';

import { resolveByteRange } from './byteRange';
import { toJpegWhenAsked } from './jpegVariant';
import { SVG_MIME, type TenantMediaStore } from './tenantMedia.store';

const MEDIA_CACHE_SECONDS = 86_400;
// A replaced track gets a new id (new URL), so the old one can be cached for good.
const AUDIO_CACHE_CONTROL = 'public, max-age=31536000, immutable';
// SVG is a document, not a picture: served locked down so that opening the URL directly can never run anything.
const SVG_CONTENT_SECURITY_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

export type MediaRoutesDependencies = {
  readonly tenantsService: TenantsService;
  readonly mediaStore: TenantMediaStore;
};

export function buildMediaRoutes({ tenantsService, mediaStore }: MediaRoutesDependencies): RouteDefinition[] {
  return [defineRoute({
    method: 'GET', path: '/v1/public/:slug/media/:id', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Imagem ou áudio da empresa (marca, fotos e som ambiente; aceita Range)',
    handler: async (context) => {
      const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
      const stored = await mediaStore.find({ tenantId: tenant.id, mediaId: context.params['id'] ?? '' });
      if (!stored) throw new NotFoundError('Imagem');
      const converted = await toJpegWhenAsked({ requestUrl: context.request.url, picture: { bytes: stored.bytes, mime: stored.mime } });
      const media = converted.mime === stored.mime ? stored : { ...stored, bytes: Buffer.from(converted.bytes), mime: converted.mime };
      const etag = `"${createHash('sha256').update(media.bytes).digest('hex').slice(0, 32)}"`;
      const headers: Record<string, string> = {
        etag, 'cache-control': media.mime.startsWith('audio/') ? AUDIO_CACHE_CONTROL : `public, max-age=${MEDIA_CACHE_SECONDS}`, 'x-content-type-options': 'nosniff', 'content-type': media.mime,
        'cross-origin-resource-policy': 'cross-origin',
      };
      if (media.mime === SVG_MIME) {
        headers['content-security-policy'] = SVG_CONTENT_SECURITY_POLICY;
        headers['content-disposition'] = 'inline';
      }
      // Safari streams and seeks audio only when the server answers byte ranges.
      headers['accept-ranges'] = 'bytes';
      if (context.request.headers.get('if-none-match') === etag) return { response: new Response(null, { status: 304, headers }) };
      const ifRange = context.request.headers.get('if-range');
      const range = ifRange === null || ifRange === etag ? resolveByteRange({ header: context.request.headers.get('range'), size: media.bytes.byteLength }) : undefined;
      if (range === 'unsatisfiable') return { response: new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${media.bytes.byteLength}` } }) };
      if (range) {
        const slice = new Uint8Array(media.bytes.subarray(range.start, range.end + 1));
        return { response: new Response(slice, { status: 206, headers: { ...headers, 'content-range': `bytes ${range.start}-${range.end}/${media.bytes.byteLength}`, 'content-length': String(slice.byteLength) } }) };
      }
      return { response: new Response(new Uint8Array(media.bytes), { headers }) };
    },
  })];
}
