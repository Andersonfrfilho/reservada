// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { createInProcessQueue, createNotificationModule, createNotificationRoutes, type NotificationModule } from '@adatechnology/notification-module';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';
import type { UserModule } from '@adatechnology/user-module';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

import { buildTemplateDefinitions } from './templateDefinitions';
import { TEMPLATE_LOCALE } from './templates.constant';

const BEARER_PREFIX = 'Bearer ';
const ADMIN_SCOPE = 'admin';
const TEMPLATE_ROUTE_PREFIX = '/notification-template';
const SUPPRESSION_KEY_PURPOSE = 'reservada-notification-suppression';

// Only the template editor is used: texts are sent by the WhatsApp module, so no channel driver or recipient exists here.
export function createReservadaNotificationModule(params: { readonly database: Database; readonly environment: Environment }): NotificationModule {
  return createNotificationModule({
    db: params.database,
    config: {
      defaultLocale: TEMPLATE_LOCALE, defaultTimezone: BUSINESS_TIME_ZONE,
      suppressionHmacKey: createHmac('sha256', params.environment.JWT_SECRET).update(SUPPRESSION_KEY_PURPOSE).digest('hex'),
      templateDefinitions: buildTemplateDefinitions(),
    },
    providers: { recipientResolver: { resolve: async () => undefined }, queue: createInProcessQueue() },
  });
}

// Templates only (list, edit, restore default, variables), for staff who can manage the robot.
export function buildNotificationHttp(params: { readonly notification: NotificationModule; readonly userModule: UserModule }): ModuleFetchRouter {
  const routes = createNotificationRoutes({ module: params.notification, scopes: { admin: [ADMIN_SCOPE] } }).filter((route) => route.path.startsWith(TEMPLATE_ROUTE_PREFIX));
  return createModuleFetchRouter({
    routes,
    basePath: '/v1',
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId) return undefined;
        if (!hasPermission({ role: toStaffRole(claims.role), permission: PERMISSION.BOT_MANAGE })) return undefined;
        return { companyId: claims.companyId, userId: claims.sub, scopes: [ADMIN_SCOPE] };
      },
    },
  });
}

export async function ensureBotTemplates(params: { readonly notification: NotificationModule; readonly tenantId: string }): Promise<void> {
  await params.notification.useCases.ensureTemplateDefinitions.execute({ companyId: params.tenantId });
}
