// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { Database } from '@/infra/database/connection';
import { NotFoundError } from '@/shared/errors/AppError';
import { csvEnumList, sortFields } from '@/shared/http/listQuery';
import { withDateRange } from '@/shared/time/dateRangeQuery';

import type { MailService } from './mail.service';
import { DELIVERY_CHANNELS, DELIVERY_STATUSES, RESEND_ATTEMPT_LIMIT } from './messageHistory.constant';
import { MessageHistoryService, isAccountTemplate } from './messageHistory.service';

const TAG = 'E-mails';
const ACCOUNT_LINK_REASON = 'Link de segurança: peça um novo pelo próprio fluxo';
const NOT_RESENDABLE_REASON = 'Esta mensagem não pode ser reenviada';

export type MessageHistoryRoutesDependencies = {
  readonly database: Database;
  readonly mail: MailService;
  readonly history: MessageHistoryService;
  readonly templateLabels: ReadonlyMap<string, string>;
};

export function buildMessageHistoryRoutes(dependencies: MessageHistoryRoutesDependencies): RouteDefinition[] {
  const { database, mail, history, templateLabels } = dependencies;
  const permission = PERMISSION.BOT_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: '/v1/message-history', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Histórico de envios (e-mail e WhatsApp)',
      querySchema: withDateRange({
        status: csvEnumList(DELIVERY_STATUSES), channel: csvEnumList(DELIVERY_CHANNELS), search: z.string().max(100).optional(),
        ...sortFields(['createdAt', 'status', 'channel', 'template']),
        page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(20),
      }),
      handler: async (context) => {
        const { items, total } = await history.list({ ...context.query, tenantId: context.staff?.tenantId ?? '', templateLabels });
        return { data: items, pagination: { total, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/message-history/resend', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Reenviar mensagens (uma nova tentativa ligada à original)',
      bodySchema: z.object({ ids: z.array(z.string().uuid()).min(1).max(RESEND_ATTEMPT_LIMIT) }),
      handler: async (context) => {
        const tenantId = context.staff?.tenantId ?? '';
        const originals = await history.findOriginals({ tenantId, deliveryIds: context.body.ids });
        if (originals.length === 0) throw new NotFoundError('Mensagem');
        const skipped: { id: string; reason: string }[] = [];
        let resent = 0;
        for (const original of originals) {
          if (original.channel !== 'email' || original.status === 'queued') { skipped.push({ id: original.deliveryId, reason: NOT_RESENDABLE_REASON }); continue; }
          if (isAccountTemplate(original.templateKey)) { skipped.push({ id: original.deliveryId, reason: ACCOUNT_LINK_REASON }); continue; }
          const attemptNumber = (await history.countResends({ tenantId, notificationId: original.notificationId })) + 1;
          await mail.resend({ tenantId, original, attemptNumber });
          await recordAudit({
            executor: database, tenantId, actorId: context.staff?.staffId, ip: context.ip, action: AUDIT_ACTION.MESSAGE_RESENT,
            targetKind: 'delivery', targetId: original.deliveryId, metadata: { template: original.templateKey, attempt: attemptNumber },
          });
          resent += 1;
        }
        return { data: { resent, skipped } };
      },
    }),
  ];
}
