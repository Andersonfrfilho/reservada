// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { lookupForRequest, type TranslationSource } from '@/modules/translations/publicTranslations';
import { NotFoundError } from '@/shared/errors/AppError';
import { readRequestLocale } from '@/shared/i18n/requestLocale';

import { LEGAL_BODY_MAXIMUM_LENGTH, LEGAL_PAGE_KINDS, LEGAL_PLACEHOLDERS, type LegalPageKind } from './legal.constant';
import type { LegalPagesService } from './legalPages.service';

const TAG = 'Páginas legais';
const readLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });
const saveBodySchema = z.object({ body: z.string().max(LEGAL_BODY_MAXIMUM_LENGTH, 'Texto longo demais') });

export type LegalRoutesDependencies = { readonly legalPagesService: LegalPagesService; readonly tenantsService: TenantsService; readonly translations?: TranslationSource };

function kindOf(raw: string | undefined): LegalPageKind {
  const kind = LEGAL_PAGE_KINDS.find((candidate) => candidate === raw);
  if (!kind) throw new NotFoundError('Página');
  return kind;
}

export function buildLegalRoutes({ legalPagesService, tenantsService, translations }: LegalRoutesDependencies): RouteDefinition[] {
  const permission = PERMISSION.SETTINGS_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/legal-pages/:kind', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Política de Privacidade, Termos de Uso ou Exclusão de dados da empresa',
      handler: async (context) => {
        readLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const locale = readRequestLocale(context.url);
        const lookup = await lookupForRequest({ translations, tenantId: tenant.id, url: context.url });
        return { data: await legalPagesService.render({ tenant, kind: kindOf(context.params['kind']), locale, translations: lookup }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/settings/legal-pages', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Páginas legais do site (texto próprio e modelo preenchido)',
      handler: async (context) => ({ data: { pages: await legalPagesService.listForStaff(actorOf(context).tenantId), placeholders: LEGAL_PLACEHOLDERS } }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/settings/legal-pages/:kind', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Salvar o texto próprio de uma página legal (vazio volta ao modelo)',
      bodySchema: saveBodySchema,
      handler: async (context) => ({ data: await legalPagesService.saveOverride({ ...actorOf(context), kind: kindOf(context.params['kind']), body: context.body.body }) }),
    }),
  ];
}
