// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';

import type { TenantMediaStore } from './tenantMedia.store';

const MEDIA_CACHE_SECONDS = 86_400;
const SVG_MIME = 'image/svg+xml';
// SVG is a document, not a picture: served locked down so that opening the URL directly can never run anything.
const SVG_CONTENT_SECURITY_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

export type MediaRoutesDependencies = {
  readonly tenantsService: TenantsService;
  readonly mediaStore: TenantMediaStore;
};

export function buildMediaRoutes({ tenantsService, mediaStore }: MediaRoutesDependencies): RouteDefinition[] {
  return [defineRoute({
    method: 'GET', path: '/v1/public/:slug/media/:id', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Imagem da empresa (marca e fotos)',
    handler: async (context) => {
      const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
      const media = await mediaStore.find({ tenantId: tenant.id, mediaId: context.params['id'] ?? '' });
      if (!media) throw new NotFoundError('Imagem');
      const etag = `"${createHash('sha256').update(media.bytes).digest('hex').slice(0, 32)}"`;
      const headers: Record<string, string> = {
        etag, 'cache-control': `public, max-age=${MEDIA_CACHE_SECONDS}`, 'x-content-type-options': 'nosniff', 'content-type': media.mime,
        'cross-origin-resource-policy': 'cross-origin',
      };
      if (media.mime === SVG_MIME) {
        headers['content-security-policy'] = SVG_CONTENT_SECURITY_POLICY;
        headers['content-disposition'] = 'inline';
      }
      if (context.request.headers.get('if-none-match') === etag) return { response: new Response(null, { status: 304, headers }) };
      return { response: new Response(new Uint8Array(media.bytes), { headers }) };
    },
  })];
}
