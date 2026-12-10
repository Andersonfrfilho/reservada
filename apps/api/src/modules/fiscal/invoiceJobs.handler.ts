// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler } from '@adatechnology/job-queue-contracts';

import { createLogger } from '@/shared/logging/logger';

import { AsaasInvoiceError } from './asaasInvoiceClient';
import type { ServiceInvoiceService } from './serviceInvoice.service';

const logger = createLogger('invoice-jobs');
const ATTEMPT_SUFFIX = /:a(\d+)$/;

// The `issue_invoice` job: sends every requested note of the reservation to Asaas. A temporary failure (network, 5xx) is thrown for the queue to retry; the text of the error never carries the provider's body.
export function createIssueInvoiceHandler(params: { readonly invoices: Pick<ServiceInvoiceService, 'issueRequested'> }): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('issue_invoice job without an owner');
    try {
      await params.invoices.issueRequested({ tenantId, reservationId: job.reference.id });
    } catch (error) {
      logger.warn('issue_invoice will retry', { reservationId: job.reference.id, error: error instanceof Error ? error.name : 'unknown' });
      throw new Error(error instanceof AsaasInvoiceError ? `invoice provider unavailable (${error.httpStatus ?? 'network'})` : 'invoice issue failed');
    }
  };
}

// The `sync_invoice` job: the safety net of the INVOICE_* notices (they can be switched off in the Asaas panel). It reads the notes again and, while one is still moving, books the next look.
export function createSyncInvoiceHandler(params: { readonly invoices: Pick<ServiceInvoiceService, 'syncReservation' | 'scheduleFollowUp'> }): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('sync_invoice job without an owner');
    const { isPending } = await params.invoices.syncReservation({ tenantId, reservationId: job.reference.id });
    const attempt = Number(ATTEMPT_SUFFIX.exec(job.idempotencyKey)?.[1] ?? 0);
    if (isPending) await params.invoices.scheduleFollowUp({ tenantId, reservationId: job.reference.id, attempt: attempt + 1 });
  };
}
