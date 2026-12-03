// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const UNIQUE_VIOLATION = '23505';
const NOTIFICATION_DEDUPE_CONSTRAINT = 'idx_notifications_dedupe';
const MAXIMUM_CAUSE_DEPTH = 5;

// The same dedupe key reached the module twice at once: the other run already queued the message, which is the outcome wanted.
export function isNotificationDedupeConflict(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < MAXIMUM_CAUSE_DEPTH && typeof current === 'object' && current !== null; depth += 1) {
    const fields = current as { readonly code?: unknown; readonly constraint_name?: unknown; readonly constraint?: unknown; readonly cause?: unknown };
    if (fields.code === UNIQUE_VIOLATION && (fields.constraint_name === NOTIFICATION_DEDUPE_CONSTRAINT || fields.constraint === NOTIFICATION_DEDUPE_CONSTRAINT)) return true;
    current = fields.cause;
  }
  return false;
}
