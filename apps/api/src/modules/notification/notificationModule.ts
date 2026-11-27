// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { createInProcessQueue, createNotificationModule, createNotificationRoutes, createNotificationWorker, type NotificationModule } from '@adatechnology/notification-module';
import { createModuleFetchRouter, type ModuleFetchRouter } from '@adatechnology/module-http/fetch';
import type { EmailDriverPort, PushDriverPort, QueuePort } from '@adatechnology/notification-contracts';
import type { UserModule } from '@adatechnology/user-module';

import type { Environment } from '@/config/environment';
import { createEmailTemplateRenderer } from '@/modules/mail/emailRenderer';
import { createLeadRecipientResolver } from '@/modules/campaigns/leadRecipientResolver';
import { createMailRecipientResolver } from '@/modules/mail/mailRecipients';
import type { Database } from '@/infra/database/connection';
import { PERMISSION, hasPermission } from '@/modules/staff/shared/permissions.constant';
import { toStaffRole } from '@/modules/staff/staffUsers.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

import { buildTemplateDefinitions } from './templateDefinitions';
import { TEMPLATE_LOCALE } from './templates.constant';

const BEARER_PREFIX = 'Bearer ';
const ADMIN_SCOPE = 'admin';
const TEMPLATE_ROUTE_PREFIX = '/notification-template';
const INBOX_ROUTE_PREFIX = '/notifications';
const PREFERENCES_ROUTE_PREFIX = '/notification-preferences';
const DEVICE_ROUTE_PREFIX = '/notification-devices';
const VAPID_ROUTE_PATH = '/push/vapid-public-key';
const SEND_ROUTE_PATH = '/notifications';
const SEND_ROUTE_METHOD = 'POST';
const SUPPRESSION_KEY_PURPOSE = 'reservada-notification-suppression';

const logger = createLogger('notification-queue');

// The in-process queue runs a delivery before `enqueue` returns; detached, a request that only queues an e-mail never waits for (or learns from) the provider.
function createDetachedQueue(inner: QueuePort): QueuePort {
  return {
    ...inner,
    enqueue: async (job) => {
      inner.enqueue(job).catch((error: unknown) => logger.warn('delivery job failed', { error: describeError(error) }));
    },
  };
}

// Three uses: the template editor (WhatsApp texts and e-mail models), the team's inbox (bell) and the e-mail channel (guests, team, accounts).
// The recipient resolver reads the address at send time; the module never stores it.
export function createReservadaNotificationModule(params: { readonly database: Database; readonly environment: Environment; readonly emailDriver?: EmailDriverPort; readonly pushDriver?: PushDriverPort }): NotificationModule {
  const queue = createDetachedQueue(createInProcessQueue());
  const module = createNotificationModule({
    db: params.database,
    config: {
      defaultLocale: TEMPLATE_LOCALE, defaultTimezone: BUSINESS_TIME_ZONE,
      suppressionHmacKey: createHmac('sha256', params.environment.JWT_SECRET).update(SUPPRESSION_KEY_PURPOSE).digest('hex'),
      templateDefinitions: buildTemplateDefinitions(),
    },
    providers: {
      recipientResolver: createLeadRecipientResolver({ database: params.database, next: createMailRecipientResolver(params.database) }), queue, ...(params.emailDriver || params.pushDriver ? { channels: { ...(params.emailDriver ? { email: params.emailDriver } : {}), ...(params.pushDriver ? { push: params.pushDriver } : {}) } } : {}), templateRenderer: createEmailTemplateRenderer(),
    },
  });
  // Deliveries queued in this process are sent by this process (one instance per company; a broker queue replaces it when there are more).
  void createNotificationWorker({ module, queue }).start();
  return module;
}

// Inbox (list, unread count, SSE, mark read) for every signed-in staff member, scoped to them by the module;
// templates (list, edit, restore default, variables) only for staff who can manage the robot.
function isMountedRoute(route: { readonly method: string; readonly path: string }): boolean {
  if (route.path.startsWith(TEMPLATE_ROUTE_PREFIX) || route.path.startsWith(PREFERENCES_ROUTE_PREFIX) || route.path.startsWith(DEVICE_ROUTE_PREFIX) || route.path === VAPID_ROUTE_PATH) return true;
  return route.path.startsWith(INBOX_ROUTE_PREFIX) && !(route.method === SEND_ROUTE_METHOD && route.path === SEND_ROUTE_PATH);
}

export function buildNotificationHttp(params: { readonly notification: NotificationModule; readonly userModule: UserModule; readonly vapidPublicKey?: string | undefined }): ModuleFetchRouter {
  const routes = createNotificationRoutes({ module: params.notification, scopes: { admin: [ADMIN_SCOPE] }, ...(params.vapidPublicKey ? { vapidPublicKey: params.vapidPublicKey } : {}) }).filter((route) => isMountedRoute(route));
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
