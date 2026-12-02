// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { desc, eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { emailOutbox } from '@/infra/database/schema';
import { ENVIRONMENT_SUBJECT_PREFIX } from '@/modules/mail/mail.constant';

export type CapturedMail = typeof emailOutbox.$inferSelect;

const POLL_MILLISECONDS = 50;
const TIMEOUT_MILLISECONDS = 8_000;

export async function listOutbox(): Promise<CapturedMail[]> {
  return database.select().from(emailOutbox).orderBy(desc(emailOutbox.createdAt));
}

// The module delivers through an in-process queue: wait for the captured message instead of sleeping a fixed time.
export async function waitForMail(match: (mail: CapturedMail) => boolean): Promise<CapturedMail> {
  const deadline = Date.now() + TIMEOUT_MILLISECONDS;
  while (Date.now() < deadline) {
    const found = (await listOutbox()).find(match);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, POLL_MILLISECONDS));
  }
  throw new Error('expected e-mail was not captured');
}

// Gives the queue time to deliver what should NOT be there, so an absence check cannot pass by being early.
export async function settleMail(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 600));
}

export function tokenOf(mail: CapturedMail): string {
  const match = /token=([A-Za-z0-9_-]+)/.exec(mail.html);
  if (!match?.[1]) throw new Error('no token link in the e-mail');
  return match[1];
}

export async function clearOutbox(): Promise<void> {
  await database.delete(emailOutbox).where(eq(emailOutbox.toAddress, emailOutbox.toAddress));
}

// The test environment is not production, so every captured subject carries the environment prefix.
export function markedSubject(subject: string): string {
  return ENVIRONMENT_SUBJECT_PREFIX + subject;
}
