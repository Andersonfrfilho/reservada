// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { normalizePersonName } from '@adatechnology/document-intake';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { ValidationError } from '@/shared/errors/AppError';
import { sortFields } from '@/shared/http/listQuery';
import { canonicalPhone, normalizePhone } from '@/shared/text/formatters';
import { isValidIsoDate } from '@/shared/time/dates';
import { withDateRange } from '@/shared/time/dateRangeQuery';

import {
  CAMPAIGN_TAG, CAMPAIGN_TEXT_MAXIMUM_LENGTH, CAMPAIGN_TERMS_MAXIMUM_LENGTH, COUPON_CODE_PATTERN, LEAD_SORT_COLUMNS, PRIVACY_REQUIRED_MESSAGE,
} from './campaign.constant';
import type { CampaignsService } from './campaigns.service';
import { normalizeCouponCode } from './couponCode';

const TEN_MINUTES_MS = 10 * 60_000;
const ONE_HOUR_MS = 60 * 60_000;
// Per IP is the flood guard (a lodge behind one proxy IP must still work); per phone and per e-mail stop one person from re-requesting.
const leadFloodLimiter = createRateLimiter({ limit: 30, windowMs: TEN_MINUTES_MS });
const leadIpLimiter = createRateLimiter({ limit: 5, windowMs: TEN_MINUTES_MS });
const leadContactLimiter = createRateLimiter({ limit: 3, windowMs: ONE_HOUR_MS });
// Codes are short: a tight limit per IP keeps the check from being a way to guess them.
const couponCheckLimiter = createRateLimiter({ limit: 20, windowMs: TEN_MINUTES_MS });
const publicReadLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');
const optionalDate = z.preprocess((value) => (value === '' || value === undefined ? null : value), isoDate.nullable());

export const campaignInputSchema = z.object({
  title: z.string().trim().max(120).default(''),
  text: z.string().trim().max(CAMPAIGN_TEXT_MAXIMUM_LENGTH).default(''),
  discountPercent: z.number().int('Use um número inteiro').min(1, 'O desconto vai de 1% a 100%').max(100, 'O desconto vai de 1% a 100%'),
  validFrom: optionalDate,
  validTo: optionalDate,
  couponCode: z.string().trim().max(24).transform(normalizeCouponCode).refine((code) => code === '' || COUPON_CODE_PATTERN.test(code), 'O cupom usa 4 a 24 letras, números ou hífen'),
  isActive: z.boolean(),
  isAutomatic: z.boolean().default(false),
  terms: z.string().trim().max(CAMPAIGN_TERMS_MAXIMUM_LENGTH).default(''),
  leadTag: z.string().trim().min(1, 'Informe a etiqueta').max(30).refine((tag) => !tag.includes(','), 'A etiqueta não pode ter vírgula'),
}).refine((value) => !value.isActive || value.title.length > 0, { message: 'Informe o título da campanha', path: ['title'] })
  .refine((value) => value.validFrom === null || value.validTo === null || value.validFrom <= value.validTo, { message: 'O fim precisa ser depois do início', path: ['validTo'] });

const leadInputSchema = z.object({
  name: z.preprocess((value) => (value === '' ? null : value), z.string().trim().min(2, 'Informe o nome').max(120).transform(normalizePersonName).nullable().default(null)),
  phone: z.string().trim().min(8, 'Informe o telefone com DDD').max(30),
  email: z.string().trim().email('E-mail inválido').max(200),
  acceptsPrivacy: z.literal(true, { message: PRIVACY_REQUIRED_MESSAGE }),
});

const leadListQuerySchema = withDateRange({
  search: z.string().max(100).optional(),
  ...sortFields([...LEAD_SORT_COLUMNS]),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
});

export type CampaignsRoutesDependencies = {
  readonly database: Database;
  readonly campaigns: CampaignsService;
  readonly tenantsService: TenantsService;
};

export function buildCampaignsRoutes(dependencies: CampaignsRoutesDependencies): RouteDefinition[] {
  const { database, campaigns, tenantsService } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/campaigns/coupon', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SETTINGS_MANAGE, tag: CAMPAIGN_TAG, summary: 'Campanha de cupom da empresa',
      handler: async (context) => ({ data: await campaigns.get(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/campaigns/coupon', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SETTINGS_MANAGE, tag: CAMPAIGN_TAG, summary: 'Salvar a campanha de cupom',
      bodySchema: campaignInputSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const saved = await campaigns.save({ tenantId: actor.tenantId, input: context.body });
        await recordAudit({
          executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.CAMPAIGN_CHANGED,
          targetKind: 'campaign', metadata: { isActive: saved.isActive, discountPercent: saved.discountPercent },
        });
        return { data: saved };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/campaigns/leads', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CUSTOMERS_READ, tag: CAMPAIGN_TAG, summary: 'Quem pediu o cupom (busca, período, ordem e página)',
      querySchema: leadListQuerySchema,
      handler: async (context) => {
        const { items, total } = await campaigns.listLeads({ ...context.query, tenantId: actorOf(context).tenantId });
        return { data: items, pagination: { total, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/campaign', auth: ROUTE_AUTH.PUBLIC, tag: CAMPAIGN_TAG, summary: 'Campanha aberta (banner do site), ou nenhuma',
      handler: async (context) => {
        publicReadLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        return { data: (await campaigns.findPublic({ tenantId: tenant.id, timezone: tenant.timezone })) ?? null };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/campaign/leads', auth: ROUTE_AUTH.PUBLIC, tag: CAMPAIGN_TAG, summary: 'Pedir o cupom (contato e consentimento)',
      bodySchema: leadInputSchema,
      handler: async (context) => {
        leadFloodLimiter.consume(context.ip);
        leadIpLimiter.consume(context.ip);
        const phone = normalizePhone(context.body.phone);
        if (!phone) throw new ValidationError('Informe o telefone com DDD', { field: 'phone' });
        const canonical = canonicalPhone(phone);
        leadContactLimiter.consume(`phone:${canonical}`);
        leadContactLimiter.consume(`email:${context.body.email.toLowerCase()}`);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const result = await campaigns.captureLead({
          tenantId: tenant.id, timezone: tenant.timezone, lead: { name: context.body.name, phone: canonical, email: context.body.email },
        });
        return { status: 201, data: { couponCode: result.couponCode, discountPercent: result.discountPercent, validTo: result.validTo } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/coupons/validate', auth: ROUTE_AUTH.PUBLIC, tag: CAMPAIGN_TAG, summary: 'Conferir um cupom (ativo e dentro da validade)',
      bodySchema: z.object({ code: z.string().trim().min(1, 'Informe o cupom').max(40) }),
      handler: async (context) => {
        couponCheckLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        return { data: await campaigns.validateCoupon({ tenantId: tenant.id, code: context.body.code }) };
      },
    }),
  ];
}
