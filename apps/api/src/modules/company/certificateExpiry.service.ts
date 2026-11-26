// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { companyCertificates } from '@/infra/database/schema';
import { createLogger } from '@/shared/logging/logger';
import { describeError } from '@/shared/errors/describeError';

import { describeValidity } from './certificate.service';
import { CERTIFICATE_NOTIFICATION_MILESTONES } from './company.constant';

const logger = createLogger('company.certificate-expiry');
const CHECK_INTERVAL_MILLISECONDS = 24 * 60 * 60 * 1000;
// Held for the duration of one check: with several instances only one runs it, the others skip.
const ADVISORY_LOCK_KEY = 7_204_001;

export type OwnerNotification = {
  readonly tenantId: string;
  readonly category: 'certificate';
  readonly title: string;
  readonly link: string;
};

// Default only logs (tests, no bell). `createApplication` passes the panel bell's `notifyStaff` instead: owner-only (company:manage), link `/empresa#certificado`.
export type NotifyOwners = (notification: OwnerNotification) => Promise<void>;
export const notifyOwnersOfCertificate: NotifyOwners = async (notification) => {
  logger.warn('owner notification not wired yet', { tenantId: notification.tenantId, title: notification.title });
};

function titleOf(params: { readonly daysRemaining: number; readonly milestone: number }): string {
  if (params.milestone === 0) return 'O certificado digital da empresa venceu';
  if (params.daysRemaining <= 1) return 'O certificado digital da empresa vence amanhã';
  return `O certificado digital da empresa vence em ${params.daysRemaining} dias`;
}

// Smallest milestone already reached (30, 7, 1 days, then expired), or undefined while the certificate is far from expiring.
export function reachedMilestone(params: { readonly validTo: Date; readonly now: Date }): { readonly milestone: number; readonly daysRemaining: number } | undefined {
  const { status, daysRemaining } = describeValidity(params);
  const days = status === 'expired' ? 0 : daysRemaining;
  const milestone = [...CERTIFICATE_NOTIFICATION_MILESTONES].reverse().find((candidate) => days <= candidate);
  return milestone === undefined ? undefined : { milestone: status === 'expired' ? 0 : milestone, daysRemaining };
}

export class CertificateExpiryCheck {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly database: Database, private readonly notify: NotifyOwners = notifyOwnersOfCertificate, private readonly now: () => Date = () => new Date()) {}

  // Each certificate is announced once per milestone; replacing it starts over. Returns how many notifications went out.
  async runOnce(): Promise<number> {
    return this.database.transaction(async (transaction) => {
      const [lock] = await transaction.execute(sql`SELECT pg_try_advisory_xact_lock(${ADVISORY_LOCK_KEY}) AS acquired`);
      if (!lock?.['acquired']) return 0;
      let sent = 0;
      for (const row of await transaction.select().from(companyCertificates)) {
        const reached = reachedMilestone({ validTo: row.validTo, now: this.now() });
        if (!reached || (row.lastNotifiedMilestone !== null && row.lastNotifiedMilestone <= reached.milestone)) continue;
        await this.notify({ tenantId: row.tenantId, category: 'certificate', title: titleOf({ ...reached }), link: '/empresa#certificado' });
        await transaction.update(companyCertificates).set({ lastNotifiedMilestone: reached.milestone }).where(eq(companyCertificates.tenantId, row.tenantId));
        sent += 1;
      }
      return sent;
    });
  }

  // One loop, never setInterval: the next run is only scheduled after the previous one ended.
  start(): void {
    if (this.timer) return;
    const tick = async (): Promise<void> => {
      try { await this.runOnce(); } catch (error) { logger.error('certificate expiry check failed', { error: describeError(error) }); }
      this.timer = setTimeout(() => void tick(), CHECK_INTERVAL_MILLISECONDS);
      this.timer.unref();
    };
    this.timer = setTimeout(() => void tick(), 0);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }
}
