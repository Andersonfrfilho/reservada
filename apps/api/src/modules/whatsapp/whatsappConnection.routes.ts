// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { messages, sessions } from '@adatechnology/meta-whatsapp-module';
import { and, eq, gte, sql } from 'drizzle-orm';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { WhatsAppModule } from './whatsappModule';

const WEBHOOK_PATH = '/v1/webhooks/whatsapp';
const VISIBLE_ID_DIGITS = 4;
const DAY_MILLISECONDS = 86_400_000;

export type WhatsAppConnectionDependencies = { readonly environment: Environment; readonly database: Database; readonly whatsapp: WhatsAppModule };

function maskIdentifier(value: string | undefined): string | null {
  if (!value) return null;
  return `${'•'.repeat(Math.max(value.length - VISIBLE_ID_DIGITS, 0))}${value.slice(-VISIBLE_ID_DIGITS)}`;
}

// What the team needs to know about the line, without a single secret: the mode, which credentials exist and the traffic of the last day.
export function buildWhatsAppConnectionRoutes(dependencies: WhatsAppConnectionDependencies): RouteDefinition[] {
  const { environment, database, whatsapp } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/whatsapp/connection', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.BOT_MANAGE, tag: 'WhatsApp', summary: 'Estado da conexão com o WhatsApp (sem segredos)',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const since = new Date(Date.now() - DAY_MILLISECONDS);
        const rows = await database.select({
          direction: messages.direction, total: sql<number>`count(*)::int`, last: sql<Date | null>`max(${messages.createdAt})`,
        }).from(messages).innerJoin(sessions, eq(sessions.id, messages.sessionId)).where(and(eq(sessions.companyId, tenantId), gte(messages.createdAt, since)))
          .groupBy(messages.direction);
        const trafficOf = (direction: string) => {
          const row = rows.find((candidate) => candidate.direction === direction);
          return { lastDay: row?.total ?? 0, lastAt: row?.last ? new Date(row.last).toISOString() : null };
        };
        return {
          data: {
            mode: whatsapp.isSimulator ? 'simulator' : 'meta',
            // Real line on and, outside production, the test simulator beside it (test numbers never reach Meta).
            isSimulatorEnabled: whatsapp.simulator !== undefined,
            apiVersion: environment.META_API_VERSION,
            webhookUrl: whatsapp.isSimulator ? null : `${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}${WEBHOOK_PATH}`,
            credentials: whatsapp.isSimulator ? null : {
              phoneNumberId: maskIdentifier(environment.META_PHONE_NUMBER_ID),
              hasAccessToken: Boolean(environment.META_ACCESS_TOKEN), hasAppSecret: Boolean(environment.META_APP_SECRET), hasVerifyToken: Boolean(environment.META_VERIFY_TOKEN),
            },
            inbound: trafficOf('inbound'), outbound: trafficOf('outbound'),
          },
        };
      },
    }),
  ];
}
