// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { readLocalClock } from '@/shared/time/dates';

import type { ReservationsService } from './reservations.service';

const logger = createLogger('pending-reservation-expiry');
const TICK_MILLISECONDS = 60 * 60 * 1000;

// Cancels the pre-reservations nobody confirmed before the stay began. Idempotent: a second run finds nothing left. Runs once a day in the
// cron service (`runOnce`) and hourly in the single-process dev mode (`start`).
export class PendingReservationExpiry {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly database: Database, private readonly reservations: Pick<ReservationsService, 'expireStalePending'>, private readonly now: () => Date = () => new Date()) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.runOnce().catch((error: unknown) => logger.warn('expiry failed', { error: describeError(error) })), TICK_MILLISECONDS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async runOnce(): Promise<number> {
    let total = 0;
    for (const tenant of await this.database.select().from(tenants)) {
      const today = readLocalClock({ now: this.now(), timezone: tenant.timezone }).date;
      total += await this.reservations.expireStalePending({ tenantId: tenant.id, today });
    }
    if (total > 0) logger.info('stale pre-reservations cancelled', { count: total });
    return total;
  }
}
