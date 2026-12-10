// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gte, sql } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { cancellationRequests, guestAccounts, reservations } from '@/infra/database/schema';
import { isBlockedByCancellations, yearStartOf } from '@/shared/booking/guestCancellation';
import { canonicalPhone } from '@/shared/text/formatters';

export type CancelBlockPerson = { readonly phone: string; readonly email: string | null | undefined; readonly guestAccountId: string | null | undefined };
export type CancelBlockState = { readonly cancelledThisYear: number; readonly limit: number; readonly isBlocked: boolean };

function phoneKey(phone: string): string {
  return canonicalPhone(phone.replace(/\D/g, ''));
}

type MatchedRequest = { readonly id: string; readonly decidedAt: Date; readonly accountId: string | null; readonly releasedAt: Date | null };

// The approved cancellations of one PERSON this calendar year (the company's own days): the same account, phone (ninth digit indifferent), e-mail or CPF, the way a coupon is held to one use per person.
// A release by the team starts the count again from that moment. Requests the team declined, and the unpaid reservations a guest closes alone, never count (owner decision 2026-12-07).
async function matchedRequestsOf(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly person: CancelBlockPerson; readonly today: string; readonly timezone: string }): Promise<MatchedRequest[]> {
  const { person } = params;
  const email = person.email?.trim().toLowerCase() || undefined;
  const wantedPhone = person.phone ? phoneKey(person.phone) : undefined;
  const [own] = person.guestAccountId ? await params.executor.select({ personHash: guestAccounts.cpfPersonHash }).from(guestAccounts).where(eq(guestAccounts.id, person.guestAccountId)).limit(1) : [];
  const rows = await params.executor.select({
    id: cancellationRequests.id, decidedAt: cancellationRequests.decidedAt, accountId: cancellationRequests.guestAccountId, releasedAt: guestAccounts.cancelBlockReleasedAt,
    phone: reservations.guestPhone, email: reservations.guestEmail, personHash: guestAccounts.cpfPersonHash,
  }).from(cancellationRequests)
    .innerJoin(reservations, eq(reservations.id, cancellationRequests.reservationId))
    .leftJoin(guestAccounts, eq(guestAccounts.id, cancellationRequests.guestAccountId))
    .where(and(
      eq(cancellationRequests.tenantId, params.tenantId), eq(cancellationRequests.status, 'approved'),
      gte(sql`(${cancellationRequests.decidedAt} AT TIME ZONE ${params.timezone})::date`, sql`${yearStartOf(params.today)}::date`),
    ));
  return rows.filter((row) => row.decidedAt !== null && (
    (person.guestAccountId !== undefined && person.guestAccountId !== null && row.accountId === person.guestAccountId)
    || (wantedPhone !== undefined && phoneKey(row.phone) === wantedPhone)
    || (email !== undefined && row.email?.toLowerCase() === email)
    || (own?.personHash && row.personHash === own.personHash)
  )).map((row) => ({ id: row.id, decidedAt: row.decidedAt as Date, accountId: row.accountId, releasedAt: row.releasedAt }));
}

export async function cancelBlockStateOf(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly person: CancelBlockPerson; readonly limit: number; readonly today: string; readonly timezone: string }): Promise<CancelBlockState> {
  const matched = await matchedRequestsOf(params);
  const releasedAt = matched.reduce<Date | null>((latest, row) => (row.releasedAt && (!latest || row.releasedAt > latest) ? row.releasedAt : latest), null);
  const counted = matched.filter((row) => !releasedAt || row.decidedAt > releasedAt).length;
  return { cancelledThisYear: counted, limit: params.limit, isBlocked: isBlockedByCancellations({ cancelledThisYear: counted, limit: params.limit }) };
}

// The team lets the person book again: every account that took part in a counted cancellation (and the one asked for) starts the year from now.
export async function releaseCancelBlock(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly guestAccountId: string; readonly today: string; readonly timezone: string }): Promise<void> {
  const [account] = await params.executor.select({ phone: guestAccounts.phone, email: guestAccounts.email }).from(guestAccounts).where(and(eq(guestAccounts.id, params.guestAccountId), eq(guestAccounts.tenantId, params.tenantId))).limit(1);
  if (!account) return;
  const matched = await matchedRequestsOf({ ...params, person: { phone: account.phone, email: account.email, guestAccountId: params.guestAccountId } });
  const ids = new Set<string>([params.guestAccountId, ...matched.flatMap((row) => (row.accountId ? [row.accountId] : []))]);
  const now = new Date();
  for (const id of ids) await params.executor.update(guestAccounts).set({ cancelBlockReleasedAt: now }).where(and(eq(guestAccounts.id, id), eq(guestAccounts.tenantId, params.tenantId)));
}
