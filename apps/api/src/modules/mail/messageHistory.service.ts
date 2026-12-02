// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import type { DateRangeFilter } from '@/shared/time/dateRangeQuery';
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';
import { addDaysToIso } from '@/shared/time/dates';

import { DELIVERY_REASON_LABEL, DELIVERY_STATUS, RETRY_LABEL, DELIVERY_STATUS_LABEL, RESENT_FROM_FIELD, TEST_CAPTURE_LABEL, type DeliveryStatus } from './messageHistory.constant';
import { MAIL_TEMPLATE_KEY } from './mail.constant';
import { DELIVERY_RETRY_ATTEMPTS } from '@/modules/notification/deliveryQueue.constant';

const SORT_COLUMN = { createdAt: sql`d.created_at`, status: sql`d.status`, channel: sql`d.channel`, template: sql`n.template_key` } as const;
const ACCOUNT_TEMPLATES: ReadonlySet<string> = new Set([MAIL_TEMPLATE_KEY.GUEST_EMAIL_CONFIRMATION, MAIL_TEMPLATE_KEY.GUEST_PASSWORD_RESET, MAIL_TEMPLATE_KEY.STAFF_PASSWORD_RESET]);

export type MessageHistoryQuery = DateRangeFilter & {
  readonly tenantId: string;
  readonly search?: string | undefined;
  readonly status?: readonly string[] | undefined;
  readonly channel?: readonly string[] | undefined;
  readonly sortBy?: keyof typeof SORT_COLUMN | undefined;
  readonly sortDirection?: 'asc' | 'desc' | undefined;
  readonly page: number;
  readonly perPage: number;
  readonly templateLabels: ReadonlyMap<string, string>;
};

export type MessageHistoryItem = {
  readonly id: string;
  readonly notificationId: string;
  readonly channel: string;
  readonly targetMasked: string | null;
  readonly templateKey: string;
  readonly templateLabel: string;
  readonly status: DeliveryStatus;
  readonly statusLabel: string;
  readonly reason: string | null;
  readonly attempt: number;
  // Set while a failed delivery waits for another try: which try is next, how many there are, and when it runs.
  readonly retry: { readonly nextAttempt: number; readonly maximumAttempts: number; readonly nextAttemptAt: string | null } | null;
  readonly createdAt: string;
  readonly isTestCapture: boolean;
  readonly capturedMailId: string | null;
  readonly isResend: boolean;
  readonly canResend: boolean;
};

type Row = {
  id: string; notification_id: string; channel: string; target_masked: string | null; template_key: string; status: string; error_code: string | null;
  attempt: number; created_at: Date; outbox_id: string | null; next_attempt_at: Date | null; payload: Record<string, unknown>;
};

function describeReason(code: string | null): string | null {
  if (!code) return null;
  return DELIVERY_REASON_LABEL[code] ?? `Recusado pelo provedor (${code})`;
}

function describeRetry(params: { readonly row: Row; readonly status: DeliveryStatus }): MessageHistoryItem['retry'] {
  if (params.status !== DELIVERY_STATUS.QUEUED || params.row.attempt < 1) return null;
  const nextAttemptAt = params.row.next_attempt_at ? new Date(params.row.next_attempt_at).toISOString() : null;
  return { nextAttempt: params.row.attempt + 1, maximumAttempts: DELIVERY_RETRY_ATTEMPTS, nextAttemptAt };
}

function toItem(row: Row, labels: ReadonlyMap<string, string>): MessageHistoryItem {
  const status = (row.status in DELIVERY_STATUS_LABEL ? row.status : DELIVERY_STATUS.QUEUED) as DeliveryStatus;
  const isTestCapture = row.outbox_id !== null;
  const retry = describeRetry({ row, status });
  const statusLabel = retry ? `${RETRY_LABEL} · ${retry.nextAttempt} de ${retry.maximumAttempts}` : isTestCapture && status !== DELIVERY_STATUS.FAILED ? TEST_CAPTURE_LABEL : DELIVERY_STATUS_LABEL[status];
  return {
    id: row.id, notificationId: row.notification_id, channel: row.channel, targetMasked: row.target_masked, templateKey: row.template_key,
    templateLabel: labels.get(row.template_key) ?? row.template_key, status, statusLabel,
    reason: describeReason(row.error_code), attempt: row.attempt, retry, createdAt: new Date(row.created_at).toISOString(), isTestCapture,
    capturedMailId: row.outbox_id, isResend: typeof row.payload[RESENT_FROM_FIELD] === 'string',
    canResend: row.channel === 'email' && status !== DELIVERY_STATUS.QUEUED && !ACCOUNT_TEMPLATES.has(row.template_key),
  };
}

function conditionsOf(query: MessageHistoryQuery): SQL[] {
  // Only what leaves the house: the team's own bell (inbox) is not a send.
  const conditions: SQL[] = [sql`d.company_id = ${query.tenantId}`, sql`d.channel IN ('email', 'whatsapp')`];
  if (query.status?.length) conditions.push(sql`d.status IN (${sql.join(query.status.map((value) => sql`${value}`), sql`, `)})`);
  if (query.channel?.length) conditions.push(sql`d.channel IN (${sql.join(query.channel.map((value) => sql`${value}`), sql`, `)})`);
  if (query.from) conditions.push(sql`d.created_at >= (${query.from}::timestamp AT TIME ZONE ${BUSINESS_TIME_ZONE})`);
  if (query.to) conditions.push(sql`d.created_at < (${addDaysToIso({ isoDate: query.to, days: 1 })}::timestamp AT TIME ZONE ${BUSINESS_TIME_ZONE})`);
  const search = query.search?.trim();
  if (search) {
    const keys = [...query.templateLabels].filter(([, label]) => label.toLowerCase().includes(search.toLowerCase())).map(([key]) => key);
    const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    const byTemplate = keys.length > 0 ? sql` OR n.template_key IN (${sql.join(keys.map((key) => sql`${key}`), sql`, `)})` : sql``;
    conditions.push(sql`(d.target_masked ILIKE ${like} OR n.template_key ILIKE ${like}${byTemplate})`);
  }
  return conditions;
}

// Reads the notification module's own delivery records (one row per attempt of a channel), newest first by default.
export class MessageHistoryService {
  constructor(private readonly database: Database) {}

  async list(query: MessageHistoryQuery): Promise<{ readonly items: MessageHistoryItem[]; readonly total: number }> {
    const where = sql.join(conditionsOf(query), sql` AND `);
    const column = query.sortBy ? SORT_COLUMN[query.sortBy] : SORT_COLUMN.createdAt;
    const direction = query.sortBy && query.sortDirection === 'asc' ? sql`ASC` : sql`DESC`;
    const from = sql`FROM notification.deliveries d JOIN notification.notifications n ON n.id = d.notification_id LEFT JOIN email_outbox o ON o.id::text = d.provider_message_id LEFT JOIN notification.queue_jobs q ON q.delivery_id = d.id AND q.attempt = d.attempt AND q.status = 'pending'`;
    const rows = await this.database.execute(sql`SELECT d.id, d.notification_id, d.channel, d.target_masked, n.template_key, d.status, d.error_code, d.attempt, d.created_at, o.id AS outbox_id, q.run_at AS next_attempt_at, n.payload
      ${from} WHERE ${where} ORDER BY ${column} ${direction}, d.id LIMIT ${query.perPage} OFFSET ${(query.page - 1) * query.perPage}`) as unknown as Row[];
    const counted = await this.database.execute(sql`SELECT count(*)::int AS total ${from} WHERE ${where}`) as unknown as { total: number }[];
    return { items: rows.map((row) => toItem(row, query.templateLabels)), total: counted[0]?.total ?? 0 };
  }

  async findOriginals(params: { readonly tenantId: string; readonly deliveryIds: readonly string[] }): Promise<ResendOriginal[]> {
    if (params.deliveryIds.length === 0) return [];
    const rows = await this.database.execute(sql`SELECT d.id AS delivery_id, d.channel, d.status, n.id AS notification_id, n.template_key, n.category, n.recipient_user_id, n.payload
      FROM notification.deliveries d JOIN notification.notifications n ON n.id = d.notification_id
      WHERE d.company_id = ${params.tenantId} AND d.id IN (${sql.join(params.deliveryIds.map((id) => sql`${id}::uuid`), sql`, `)})`) as unknown as {
      delivery_id: string; channel: string; status: string; notification_id: string; template_key: string; category: string; recipient_user_id: string; payload: Record<string, unknown>;
    }[];
    return rows.map((row) => ({
      deliveryId: row.delivery_id, channel: row.channel, status: row.status, notificationId: row.notification_id, templateKey: row.template_key, category: row.category,
      recipientId: row.recipient_user_id, payload: row.payload,
    }));
  }

  // How many resends the original already has: the next attempt number, and the idempotency key of that attempt.
  async countResends(params: { readonly tenantId: string; readonly notificationId: string }): Promise<number> {
    const rows = await this.database.execute(sql`SELECT count(*)::int AS total FROM notification.notifications WHERE company_id = ${params.tenantId} AND payload ->> ${RESENT_FROM_FIELD} = ${params.notificationId}`) as unknown as { total: number }[];
    return rows[0]?.total ?? 0;
  }
}

export type ResendOriginal = {
  readonly deliveryId: string; readonly channel: string; readonly status: string; readonly notificationId: string; readonly templateKey: string;
  readonly category: string; readonly recipientId: string; readonly payload: Record<string, unknown>;
};

export const isAccountTemplate = (templateKey: string): boolean => ACCOUNT_TEMPLATES.has(templateKey);
