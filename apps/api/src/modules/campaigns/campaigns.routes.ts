// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { normalizePersonName } from '@adatechnology/document-intake';
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createPersistentRateLimiter } from '@/infra/http/persistentRateLimiter';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { ValidationError } from '@/shared/errors/AppError';
import { canonicalPhone, normalizePhone } from '@/shared/text/formatters';

import { CAMPAIGN_TAG, PRIVACY_REQUIRED_MESSAGE } from './campaign.constant';
import type { CampaignSiteService } from './campaignSite.service';

const TEN_MINUTES_MS = 10 * 60_000;
const ONE_HOUR_MS = 60 * 60_000;
// Per IP is the flood guard (a lodge behind one proxy IP must still work); per phone and per e-mail stop one person from re-requesting.
const leadFloodLimiter = createRateLimiter({ limit: 30, windowMs: TEN_MINUTES_MS });
const leadIpLimiter = createPersistentRateLimiter({ scope: 'public.campaign-lead-ip', limit: 5, windowMs: TEN_MINUTES_MS });
const leadContactLimiter = createPersistentRateLimiter({ scope: 'public.campaign-lead-contact', limit: 3, windowMs: ONE_HOUR_MS });
// Codes are short: a tight limit per IP keeps the check from being a way to guess them.
const couponCheckLimiter = createPersistentRateLimiter({ scope: 'public.coupon-check', limit: 20, windowMs: TEN_MINUTES_MS });
const publicReadLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });

const leadInputSchema = z.object({
  name: z.preprocess((value) => (value === '' ? null : value), z.string().trim().min(2, 'Informe o nome').max(120).transform(normalizePersonName).nullable().default(null)),
  phone: z.string().trim().min(8, 'Informe o telefone com DDD').max(30),
  email: z.string().trim().email('E-mail inválido').max(200),
  acceptsPrivacy: z.literal(true, { message: PRIVACY_REQUIRED_MESSAGE }),
});

export type CampaignsRoutesDependencies = {
  readonly campaigns: CampaignSiteService;
  readonly tenantsService: TenantsService;
};

// The panel talks to the coupon module (`/v1/coupons`); these are the site's routes, found by company slug, in the shape the site already uses.
export function buildCampaignsRoutes(dependencies: CampaignsRoutesDependencies): RouteDefinition[] {
  const { campaigns, tenantsService } = dependencies;
  return [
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
        await leadIpLimiter.consume(context.ip);
        const phone = normalizePhone(context.body.phone);
        if (!phone) throw new ValidationError('Informe o telefone com DDD', { field: 'phone' });
        const canonical = canonicalPhone(phone);
        await leadContactLimiter.consume(`phone:${canonical}`);
        await leadContactLimiter.consume(`email:${context.body.email.toLowerCase()}`);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const result = await campaigns.captureLead({ tenantId: tenant.id, timezone: tenant.timezone, lead: { name: context.body.name, phone: canonical, email: context.body.email } });
        return { status: result.outcome === 'created' ? 201 : 200, data: { outcome: result.outcome, couponCode: result.couponCode, discountPercent: result.discountPercent, validTo: result.validTo } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/coupons/validate', auth: ROUTE_AUTH.PUBLIC, tag: CAMPAIGN_TAG, summary: 'Conferir um cupom (ativo e dentro da validade)',
      bodySchema: z.object({ code: z.string().trim().min(1, 'Informe o cupom').max(40) }),
      handler: async (context) => {
        await couponCheckLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const { couponCode, discountPercent } = await campaigns.resolveCoupon({ tenantId: tenant.id, code: context.body.code });
        return { data: { couponCode, discountPercent } };
      },
    }),
  ];
}
