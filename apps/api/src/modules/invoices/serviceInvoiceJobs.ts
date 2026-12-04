// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler } from '@adatechnology/job-queue-contracts';

import { NotFoundError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';

import { AsaasInvoiceError } from './asaasInvoiceGateway';
import { InvoiceNotAllowedError, InvoicesNotConfiguredError } from './serviceInvoice.errors';
import { InvoiceStillPendingError, type ServiceInvoicesService } from './serviceInvoices.service';

const logger = createLogger('service-invoice-jobs');

function invoiceIdOf(suffix: unknown): string | undefined {
  const value = typeof suffix === 'string' ? suffix : '';
  return /^[0-9a-f-]{36}/i.exec(value)?.[0];
}

// What the provider refused for good (bad fiscal data, a city rule) stops the job and leaves the note in `error` for the team; network and 5xx try again with backoff.
function classify(error: unknown): unknown {
  if (error instanceof NotFoundError || error instanceof InvoiceNotAllowedError || error instanceof InvoicesNotConfiguredError) return new PermanentJobError(error.constructor.name);
  if (error instanceof AsaasInvoiceError && !error.isTemporary) return new PermanentJobError(`provider refused (${error.status})`);
  if (error instanceof InvoiceStillPendingError) return new Error(`invoice ${error.status}`);
  return new Error(error instanceof AsaasInvoiceError ? `provider unavailable (${error.status})` : 'invoice job failed');
}

function jobInvoiceOf(job: { readonly ownerRef?: string | null | undefined; readonly idempotencyKey?: string | null | undefined }): { readonly tenantId: string; readonly invoiceId: string } {
  const tenantId = job.ownerRef;
  const invoiceId = invoiceIdOf(job.idempotencyKey?.split(':')[2]);
  if (!tenantId || !invoiceId) throw new PermanentJobError('invoice job without owner or invoice');
  return { tenantId, invoiceId };
}

export function createIssueInvoiceHandler(params: { readonly invoices: Pick<ServiceInvoicesService, 'issue' | 'markRefused'> }): JobHandler {
  return async ({ job }) => {
    const target = jobInvoiceOf(job);
    try {
      await params.invoices.issue(target);
    } catch (error) {
      const classified = classify(error);
      if (classified instanceof PermanentJobError && error instanceof AsaasInvoiceError) await params.invoices.markRefused({ ...target, descriptions: error.descriptions });
      logger.warn('issue_invoice failed', { invoiceId: target.invoiceId, kind: classified instanceof PermanentJobError ? 'permanent' : 'retry' });
      throw classified;
    }
  };
}

export function createSyncInvoiceHandler(params: { readonly invoices: Pick<ServiceInvoicesService, 'sync'> }): JobHandler {
  return async ({ job }) => {
    const target = jobInvoiceOf(job);
    try {
      await params.invoices.sync(target);
    } catch (error) {
      throw classify(error);
    }
  };
}
