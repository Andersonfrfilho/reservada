// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createCouponModule, createCouponRoutes, type CouponModule } from '@adatechnology/coupon-module';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';
import type { CustomerModule } from '@adatechnology/customer-module';
import type { UserModule } from '@adatechnology/user-module';
import { eq } from 'drizzle-orm';

import { couponDatabase, type Database } from '@/infra/database/connection';
import { couponCampaigns } from '@/infra/database/schema';
import { addCustomerTag } from '@/modules/customers/customerAnnotations.routes';
import type { CustomersSyncService } from '@/modules/customers/customersSync.service';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

import { COUPONS_ADMIN_SCOPE, COUPONS_BASE_PATH, COUPONS_SERVICE_SCOPE, DEFAULT_LEAD_TAG } from './campaign.constant';
import { toLocalDates } from './campaignWindow';

const BEARER_PREFIX = 'Bearer ';
const COUNTRY_CODE = '55';
const logger = createLogger('coupons');
const AUDITED_OPERATIONS: ReadonlySet<string> = new Set(['createCampaign', 'updateCampaign', 'removeCampaign', 'generateCouponCodes', 'setCouponCodeStatus', 'anonymiseCampaignLead']);

export type CouponMail = {
  readonly tenantId: string;
  readonly leadId: string;
  readonly email: string;
  readonly name: string | null;
  readonly couponCode: string;
  readonly discountPercent: number;
  readonly validTo: string | null;
  readonly terms: string;
};

export type CouponsModuleDependencies = {
  readonly database: Database;
  readonly customers: CustomerModule;
  readonly customersSync: CustomersSyncService;
  readonly sendCouponMail: (mail: CouponMail) => Promise<void>;
};

// Campaigns created before the module kept their customer tag in the old table (same id); new ones use the default.
async function leadTagOf(params: { readonly database: Database; readonly campaignId: string }): Promise<string> {
  const [legacy] = await params.database.select({ leadTag: couponCampaigns.leadTag }).from(couponCampaigns).where(eq(couponCampaigns.id, params.campaignId));
  return legacy?.leadTag ?? DEFAULT_LEAD_TAG;
}

// Module without the follow-up (customer link, tag, e-mail): the tenant-pack import and the demo data write campaigns and contacts, never notify.
export function createBareCouponModule(database: Database): CouponModule {
  return createCouponModule({ db: couponDatabase, config: { phoneCountryCode: COUNTRY_CODE }, hooks: { onExported: () => undefined } });
}

export function createReservadaCouponModule(dependencies: CouponsModuleDependencies): CouponModule {
  const { database, customers, customersSync } = dependencies;
  return createCouponModule({
    db: couponDatabase,
    config: { phoneCountryCode: COUNTRY_CODE, adminScopes: [COUPONS_ADMIN_SCOPE], serviceScopes: [COUPONS_SERVICE_SCOPE] },
    providers: {
      logger,
      customerIdentity: {
        resolve: async ({ companyId, contact }) => {
          if (!contact.phone) return undefined;
          const linked = await customersSync.link({ tenantId: companyId, phone: contact.phone, name: contact.name ?? undefined, email: contact.email ?? undefined });
          return linked?.id;
        },
      },
      // The first e-mail only: asking again never queues a second one (the lead id is also the dedupe key).
      leadNotifier: {
        sendCoupon: async ({ companyId, leadId, contact, campaign, code, isResend }) => {
          if (isResend || !contact.email || campaign.discount.kind !== 'percent') return;
          const { validTo } = toLocalDates({ startsAt: campaign.startsAt, endsAt: campaign.endsAt, timezone: BUSINESS_TIME_ZONE });
          await dependencies.sendCouponMail({ tenantId: companyId, leadId, email: contact.email, name: contact.name, couponCode: code, discountPercent: campaign.discount.value, validTo, terms: campaign.terms });
        },
      },
    },
    hooks: {
      onLeadCaptured: async ({ lead, campaign }) => {
        if (!lead.customerRef) return;
        const tag = await leadTagOf({ database, campaignId: campaign.id });
        await addCustomerTag({ customers, tenantId: lead.companyId, customerId: lead.customerRef, tag }).catch((error: unknown) => logger.warn('campaign lead tag failed', { leadId: lead.id, error: describeError(error) }));
      },
      onExported: (event) => recordAudit({
        executor: database, tenantId: event.companyId, actorId: event.userId, action: AUDIT_ACTION.LIST_EXPORTED, targetKind: 'export',
        metadata: { area: `coupons-${event.kind}`, format: event.format, scope: 'all', rowCount: event.rowCount, filters: event.filters },
      }),
    },
  });
}

export function buildCouponsHttp(params: { readonly coupons: CouponModule; readonly userModule: UserModule; readonly database: Database }): ModuleFetchRouter {
  const { database } = params;
  // Admin and service routes only: the site talks to the app's own `/v1/public/:slug/...` routes, which find the company by slug.
  const routes = createCouponRoutes({ module: params.coupons }).map((route) => {
    if (!AUDITED_OPERATIONS.has(route.operationId)) return route;
    return {
      ...route,
      handler: async (context: Parameters<typeof route.handler>[0]) => {
        const result = await route.handler(context);
        if (context.auth) {
          await recordAudit({
            executor: database, tenantId: context.auth.companyId, actorId: context.auth.userId, ip: context.ip, action: AUDIT_ACTION.CAMPAIGN_CHANGED,
            targetKind: 'campaign', targetId: context.params['id'], metadata: { operation: route.operationId },
          });
        }
        return result;
      },
    };
  });
  return createModuleFetchRouter({
    routes,
    basePath: COUPONS_BASE_PATH,
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId || !hasPermission({ role: toStaffRole(claims.role), permission: PERMISSION.SETTINGS_MANAGE })) return undefined;
        return { companyId: claims.companyId, userId: claims.sub, scopes: [COUPONS_ADMIN_SCOPE] };
      },
    },
  });
}
