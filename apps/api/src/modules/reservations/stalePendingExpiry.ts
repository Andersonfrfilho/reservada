// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, lte } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createLogger } from '@/shared/logging/logger';
import { readLocalClock } from '@/shared/time/dates';

import { CHANGE_ORIGIN } from './reservationChanges';
import type { ReservationsService } from './reservations.service';

const logger = createLogger('stale-pending-expiry');
export const STALE_PENDING_REASON = 'pending_entry_date_reached';

// A request still `pending` (never turned into a payable hold nor confirmed) on the day its stay starts can no longer be honoured: it is cancelled
// by the system (coupon use given back, audited) so it stops showing as an open request. Quotes (`requestType` quote) and holds are other flows.
// Idempotent: `setStatusBySystem` acts only on rows still `pending`, so a second run finds nothing. Runs in the daily cron service.
export class StalePendingExpiry {
  constructor(private readonly database: Database, private readonly reservationsService: Pick<ReservationsService, 'setStatusBySystem' | 'publish'>, private readonly now: () => Date = () => new Date()) {}

  async runOnce(): Promise<number> {
    let cancelled = 0;
    for (const tenant of await this.database.select({ id: tenants.id, timezone: tenants.timezone }).from(tenants)) {
      const today = readLocalClock({ now: this.now(), timezone: tenant.timezone }).date;
      const stale = await this.database.select({ id: reservations.id }).from(reservations).where(and(
        eq(reservations.tenantId, tenant.id), eq(reservations.status, 'pending'), eq(reservations.requestType, 'reservation'), lte(reservations.checkIn, today),
      ));
      for (const { id } of stale) {
        const outcome = await this.reservationsService.setStatusBySystem({ tenantId: tenant.id, reservationId: id, from: ['pending'], to: 'cancelled', origin: CHANGE_ORIGIN.SYSTEM, reason: STALE_PENDING_REASON });
        if (!outcome.changed) continue;
        this.reservationsService.publish({ tenantId: tenant.id, reservationId: id });
        cancelled += 1;
      }
    }
    if (cancelled > 0) logger.info('stale pre-reservations cancelled', { count: cancelled });
    return cancelled;
  }
}
