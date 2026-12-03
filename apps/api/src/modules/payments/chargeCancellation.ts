// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { companyPaymentConnections } from '@/infra/database/schema';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';

// Born in the transaction that closes the reservation (cancelled, refused, expired): the charge the guest could still pay leaves the provider through the queue,
// never inside the closing. A company that never connected a provider has no charge to take back: it gets no job. One job per closing (the handler cancels what is open by then).
export async function scheduleChargeCancellation(params: {
  readonly scheduler: ReservationJobScheduler;
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly reservationId: string;
}): Promise<void> {
  const { executor, tenantId, reservationId } = params;
  const [connection] = await executor.select({ tenantId: companyPaymentConnections.tenantId }).from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, tenantId));
  if (!connection) return;
  await params.scheduler.schedule({ kind: RESERVATION_JOB_KIND.CANCEL_CHARGE, tenantId, reservationId, runAt: new Date(), suffix: randomUUID() }, { transaction: executor });
}
