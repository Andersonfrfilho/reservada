// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { splitDateRange } from '@/shared/time/dateRangeText';

import { SINGLE_DATE_NODES, STAY_ARRIVAL_NODES } from './flows/botFlows.constant';

type JobWithMessage = { readonly kind: string; readonly companyId?: string; readonly message?: { readonly from?: string; readonly text?: { readonly body?: string } } };

// Both dates sent at the arrival question ("23/12\n26/12"): the flow gets the arrival as the answer and the departure is applied right after it
// (`checkOut`, kept for this turn only). The single-day questions (event) take the first date. Any other node keeps the message as typed.
export async function splitStayDatesAnswer<TJob extends { readonly kind: string }>(params: { readonly database: Database; readonly job: TJob }): Promise<{ readonly job: TJob; readonly checkOut: string | undefined }> {
  const unchanged = { job: params.job, checkOut: undefined };
  const { companyId, message } = params.job as JobWithMessage;
  const body = message?.text?.body;
  if (params.job.kind !== 'message' || typeof body !== 'string' || !companyId || !message?.from) return unchanged;
  const range = splitDateRange(body);
  if (!range) return unchanged;
  const [session] = await params.database.select({ nodeId: sessions.currentNodeId, mode: sessions.mode }).from(sessions)
    .where(and(eq(sessions.companyId, companyId), eq(sessions.whatsappNumber, message.from)));
  const nodeId = session?.nodeId;
  if (!nodeId || session.mode === 'human') return unchanged;
  const isArrival = STAY_ARRIVAL_NODES.has(nodeId);
  if (!isArrival && !SINGLE_DATE_NODES.has(nodeId)) return unchanged;
  const rewritten = { ...message, text: { ...message.text, body: range.checkIn } };
  return { job: { ...params.job, message: rewritten }, checkOut: isArrival ? range.checkOut : undefined };
}
