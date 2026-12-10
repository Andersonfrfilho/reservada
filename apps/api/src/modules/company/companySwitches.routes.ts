// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { isOrderPaymentEnabled, isSiteChatEnabled, isSiteRequestWhatsAppEnabled, isUndecidedPackageAllowed, isWelcomeSurpriseEnabled } from '@/modules/tenants/companySwitches';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import type { SiteSettings } from '@/infra/database/schema';

const PATH = '/v1/company/switches';

const switchesSchema = z.object({ isWelcomeSurpriseEnabled: z.boolean(), isSiteRequestWhatsAppEnabled: z.boolean(), isUndecidedPackageAllowed: z.boolean(), isSiteChatEnabled: z.boolean().optional(), isOrderPaymentEnabled: z.boolean().optional() });

function viewOf(settings: SiteSettings): z.infer<typeof switchesSchema> {
  return { isWelcomeSurpriseEnabled: isWelcomeSurpriseEnabled(settings), isSiteRequestWhatsAppEnabled: isSiteRequestWhatsAppEnabled(settings), isUndecidedPackageAllowed: isUndecidedPackageAllowed(settings), isSiteChatEnabled: isSiteChatEnabled(settings), isOrderPaymentEnabled: isOrderPaymentEnabled(settings) };
}

export type CompanySwitchesRoutesDependencies = { readonly tenantsService: TenantsService };

// Per-company on/off choices that live in the site settings but are edited on the Empresa page (the Site form never sends them).
export function buildCompanySwitchesRoutes(dependencies: CompanySwitchesRoutesDependencies): RouteDefinition[] {
  const { tenantsService } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, tag: 'Empresa', summary: 'Chaves da empresa: surpresa de boas-vindas e resumo do pedido pelo WhatsApp',
      handler: async (context) => ({ data: viewOf(await tenantsService.getSiteSettings(actorOf(context).tenantId)) }),
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Empresa', summary: 'Ligar ou desligar a surpresa de boas-vindas e o resumo do pedido pelo WhatsApp',
      bodySchema: switchesSchema,
      handler: async (context) => {
        const settings = await tenantsService.mutateSiteSettings({
          ...actorOf(context), auditAction: AUDIT_ACTION.COMPANY_SWITCHES_CHANGED,
          mutate: async (current) => ({
            ...current,
            welcomeSurprise: { isEnabled: context.body.isWelcomeSurpriseEnabled },
            packageChoice: { isUndecidedAllowed: context.body.isUndecidedPackageAllowed },
            ...(context.body.isSiteChatEnabled === undefined ? {} : { siteChat: { isEnabled: context.body.isSiteChatEnabled } }),
            ...(context.body.isOrderPaymentEnabled === undefined ? {} : { orderPayment: { isEnabled: context.body.isOrderPaymentEnabled } }),
            guestNotifications: { ...current.guestNotifications, isSiteRequestWhatsAppEnabled: context.body.isSiteRequestWhatsAppEnabled },
          }),
        });
        return { data: viewOf(settings) };
      },
    }),
  ];
}
