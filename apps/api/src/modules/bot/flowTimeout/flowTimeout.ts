// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { messages, sessions } from '@adatechnology/meta-whatsapp-module';
import { desc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

export const DEFAULT_FLOW_TIMEOUT_MINUTES = 60;
export const MAXIMUM_FLOW_TIMEOUT_MINUTES = 7 * 24 * 60;
const MILLISECONDS_PER_MINUTE = 60_000;

// Minutes a conversation may sit still in the middle of a flow; 0 = never expires; absent = the default hour.
export function readFlowTimeoutMinutes(value: number | undefined): number {
  if (value === undefined || !Number.isInteger(value) || value < 0) return DEFAULT_FLOW_TIMEOUT_MINUTES;
  return Math.min(value, MAXIMUM_FLOW_TIMEOUT_MINUTES);
}

// The flow position is dropped when the message before the one just received is older than the timeout:
// the customer who comes back starts the robot from the beginning instead of answering an old question.
export async function expireIdleFlow(params: {
  readonly database: Database; readonly sessionId: string; readonly timeoutMinutes: number; readonly now: Date;
}): Promise<boolean> {
  if (params.timeoutMinutes <= 0) return false;
  const recent = await params.database.select({ createdAt: messages.createdAt }).from(messages)
    .where(eq(messages.sessionId, params.sessionId)).orderBy(desc(messages.createdAt)).limit(2);
  const previous = recent[1];
  if (!previous) return false;
  const idleMilliseconds = params.now.getTime() - previous.createdAt.getTime();
  if (idleMilliseconds < params.timeoutMinutes * MILLISECONDS_PER_MINUTE) return false;
  await params.database.update(sessions).set({ flowKey: null, currentNodeId: null }).where(eq(sessions.id, params.sessionId));
  return true;
}
