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
const INBOX_ROUTE_PREFIX = '/notifications';
const SEND_ROUTE_PATH = '/notifications';
const SEND_ROUTE_METHOD = 'POST';
const SUPPRESSION_KEY_PURPOSE = 'reservada-notification-suppression';

// Two uses: the template editor (texts are sent by the WhatsApp module) and the team's inbox (bell). Only the inbox channel
// exists, so a recipient carries no address: the notice is read in the panel by the signed-in user.
export function createReservadaNotificationModule(params: { readonly database: Database; readonly environment: Environment }): NotificationModule {
  return createNotificationModule({
    db: params.database,
    config: {
      defaultLocale: TEMPLATE_LOCALE, defaultTimezone: BUSINESS_TIME_ZONE,
      suppressionHmacKey: createHmac('sha256', params.environment.JWT_SECRET).update(SUPPRESSION_KEY_PURPOSE).digest('hex'),
      templateDefinitions: buildTemplateDefinitions(),
    },
    providers: { recipientResolver: { resolve: async () => ({}) }, queue: createInProcessQueue() },
  });
}

// Inbox (list, unread count, SSE, mark read) for every signed-in staff member, scoped to them by the module;
// templates (list, edit, restore default, variables) only for staff who can manage the robot.
function isMountedRoute(route: { readonly method: string; readonly path: string }): boolean {
  if (route.path.startsWith(TEMPLATE_ROUTE_PREFIX)) return true;
  return route.path.startsWith(INBOX_ROUTE_PREFIX) && !(route.method === SEND_ROUTE_METHOD && route.path === SEND_ROUTE_PATH);
}

export function buildNotificationHttp(params: { readonly notification: NotificationModule; readonly userModule: UserModule }): ModuleFetchRouter {
  const routes = createNotificationRoutes({ module: params.notification, scopes: { admin: [ADMIN_SCOPE] } }).filter((route) => isMountedRoute(route));
  return createModuleFetchRouter({
    routes,
    basePath: '/v1',
    authResolver: {
      resolve: async ({ headers }) => {
        const authorization = headers['authorization'];
        if (!authorization?.startsWith(BEARER_PREFIX)) return undefined;
        const claims = await params.userModule.verifyAccessToken(authorization.slice(BEARER_PREFIX.length));
        if (!claims?.companyId) return undefined;
        const canEditTemplates = hasPermission({ role: toStaffRole(claims.role), permission: PERMISSION.BOT_MANAGE });
        return { companyId: claims.companyId, userId: claims.sub, scopes: canEditTemplates ? [ADMIN_SCOPE] : [] };
      },
    },
  });
}

export async function ensureBotTemplates(params: { readonly notification: NotificationModule; readonly tenantId: string }): Promise<void> {
  await params.notification.useCases.ensureTemplateDefinitions.execute({ companyId: params.tenantId });
}
