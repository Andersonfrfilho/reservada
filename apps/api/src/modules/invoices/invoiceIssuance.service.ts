// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type { JobQueuePort } from '@adatechnology/job-queue-contracts';
import { and, desc, eq, notInArray, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { companyFiscalSettings, reservations, serviceInvoices } from '@/infra/database/schema';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { isDemoPhoneNumber } from '@/modules/mail/demoRecipients';
import { buildInvoiceNotice, INVOICE_NOTICE_KIND, type InvoiceNoticeKind } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { RESERVATION_CHARGE_REFERENCE_PREFIX } from '@/modules/payments/reservationCharge.constant';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { RESERVATION_JOB_KIND, RESERVATION_JOB_REFERENCE_TYPE } from '@/modules/shared/jobs/reservationJob.constant';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { ForbiddenError, NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';

import type { FiscalSettingsService } from './fiscalSettings.service';
import {
  FISCAL_ENVIRONMENT, INVOICE_AUDIT_TARGET, INVOICE_CANCEL_REASON_MINIMUM_LENGTH, INVOICE_FILE_CONTENT_TYPE, INVOICE_JOB_MAX_ATTEMPTS, INVOICE_NOT_FOUND_LABEL, INVOICE_ORIGIN, INVOICE_STATUS,
  INVOICE_STATUS_TEXT, INVOICE_STORAGE_FOLDER, INVOICED_CHARGE_PURPOSES, ISSUANCE_BLOCK, ISSUANCE_BLOCK_TEXT, describeIssuanceBlock, isReissuableInvoice, isReplaceableInvoice, type FiscalEnvironment, type InvoiceFileKind, type InvoiceStatus,
} from './invoices.constant';
import { InvoiceIssuanceBlockedError, InvoiceIssuerUnavailableError, InvoiceNotCancellableError, InvoiceNotReissuableError } from './invoices.errors';
import { describeAutomaticService, describeManualItems, totalOfManualItems, type ManualItem } from './invoiceManual';
import { readTakerDocument, resolveTaker, type InvoiceTaker } from './invoiceTaker';
import { checkIssuedInvoice, ISSUED_INVOICE_CHECK, takerDocumentOf } from './invoiceXmlCheck';
import type { ConsultInvoiceOutcome, IssuerCompany, ServiceInvoiceIssuerPort } from './serviceInvoiceIssuer.port';

const logger = createLogger('invoice-issuance');
const RETRY_SIGNAL = 'invoice issuance will be retried';
// The states a note never leaves by itself: an unexpected failure must not overwrite them.
const SETTLED_STATUSES = [INVOICE_STATUS.AUTHORIZED, INVOICE_STATUS.CANCELLED];
const ACTIVE_JOB_STATUSES = ['pending', 'running'];

export type InvoiceRow = typeof serviceInvoices.$inferSelect;

export type InvoiceChargeRef = { readonly id: string; readonly tenantKey: string; readonly reference: string; readonly purpose: string; readonly amountCents: number };

type ReconcileParams = {
  readonly invoice: InvoiceRow; readonly company: IssuerCompany; readonly dpsNumber: string; readonly knownKey: string | undefined; readonly message: string; readonly isLastAttempt: boolean; readonly reservationCode: string;
  // What was sent; undefined when the key is the one this invoice already received from its own authorized answer (no check needed).
  readonly sent: { readonly taker: InvoiceTaker } | undefined;
};

export type InvoiceIssuanceDependencies = {
  readonly database: Database;
  readonly settings: Pick<FiscalSettingsService, 'evaluate' | 'companyForTest'>;
  readonly issuer: ServiceInvoiceIssuerPort;
  readonly storage: ObjectStorage;
  readonly queue: Pick<JobQueuePort, 'schedule'>;
  readonly notifyStaff: NotifyStaff;
  // The CPF the guest let the company keep (sealed); undefined when there is none.
  readonly storedCpfOf: (scope: { readonly tenantId: string; readonly guestAccountId: string }) => Promise<string | undefined>;
  // Queues the e-mail with the note (idempotent per invoice); rejects when it cannot be queued so the job tries again.
  readonly sendInvoiceMail: (params: { readonly tenantId: string; readonly reservationId: string; readonly invoice: InvoiceRow; readonly hasPdf: boolean }) => Promise<void>;
  readonly renderPdf: (params: { readonly tenantId: string; readonly xml: string; readonly isCancelled?: boolean }) => Promise<Uint8Array>;
  // Whether the charge was made with the gateway in live mode (a test charge never gets a production note, which has fiscal value).
  readonly isChargeLive: (params: { readonly tenantId: string; readonly chargeId: string }) => Promise<boolean>;
  readonly now?: (() => Date) | undefined;
};

// The issue_invoice job of a note still on its way, for the team's "N de M, próxima às HH:MM".
export type InvoiceRetrySchedule = { readonly attempts: number; readonly maxAttempts: number; readonly nextRunAt: Date };

export type IssueParams = {
  readonly tenantId: string;
  readonly invoiceId: string;
  // The last run of the job (or a person's try now): an answer that cannot be confirmed ends `failed` instead of waiting for another run.
  readonly isLastAttempt: boolean;
  // Typed by a person; goes to the issuer from memory and is never stored.
  readonly takerDocument?: string | undefined;
};
export type IssueResult = { readonly invoice: InvoiceRow; readonly shouldRetry: boolean };

export type RequestedInvoice = { readonly invoiceId: string } | undefined;

const fileKeyOf = (tenantId: string): string => `tenants/${tenantId}/${INVOICE_STORAGE_FOLDER}/${randomUUID()}`;

// The NFS-e Nacional of a paid stay charge: a row per charge (the unique index is the idempotency), a durable `issue_invoice` job born with it, and a state machine
// pending -> authorized | rejected | needs_taker_document | failed (-> cancelled). Network or ambiguous answers retry; the DPS number is reserved once per invoice and
// reused by every retry, so a second try can only be recognised as a duplicate (and the existing note adopted), never issue another note.
export class InvoiceIssuanceService {
  constructor(private readonly dependencies: InvoiceIssuanceDependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  // Called by the settlement of an approved charge (idempotent: the hook is repeated until it concludes).
  async requestForCharge(charge: InvoiceChargeRef): Promise<RequestedInvoice> {
    if (!INVOICED_CHARGE_PURPOSES.has(charge.purpose) || !charge.reference.startsWith(RESERVATION_CHARGE_REFERENCE_PREFIX)) return undefined;
    const tenantId = charge.tenantKey;
    const reservationId = charge.reference.slice(RESERVATION_CHARGE_REFERENCE_PREFIX.length);
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.id, reservationId), eq(reservations.tenantId, tenantId)));
    if (!row || isDemoPhoneNumber(row.guestPhone)) return undefined;
    const readiness = await this.dependencies.settings.evaluate(tenantId);
    if (!readiness.isReady) {
      logger.info('invoice not requested', { reservationId, chargeId: charge.id, block: readiness.block });
      return undefined;
    }
    const { environment } = readiness.company;
    if (environment === FISCAL_ENVIRONMENT.PRODUCTION && !(await this.dependencies.isChargeLive({ tenantId, chargeId: charge.id }))) {
      logger.info('invoice not requested', { reservationId, chargeId: charge.id, block: ISSUANCE_BLOCK.PAYMENT_TEST_MODE });
      return undefined;
    }
    return this.dependencies.database.transaction(async (transaction) => {
      const [created] = await transaction.insert(serviceInvoices).values({
        tenantId, reservationId, chargeId: charge.id, status: INVOICE_STATUS.PENDING, amountCents: charge.amountCents, origin: INVOICE_ORIGIN.AUTO, environment,
      }).onConflictDoNothing({ target: serviceInvoices.chargeId }).returning({ id: serviceInvoices.id });
      if (!created) return undefined;
      await this.scheduleJob({ transaction, tenantId, reservationId, invoiceId: created.id, key: `${RESERVATION_JOB_KIND.ISSUE_INVOICE}:${charge.id}` });
      return { invoiceId: created.id };
    });
  }

  private async scheduleJob(params: { readonly transaction: DatabaseExecutor; readonly tenantId: string; readonly reservationId: string; readonly invoiceId: string; readonly key: string }): Promise<void> {
    await this.dependencies.queue.schedule({
      kind: RESERVATION_JOB_KIND.ISSUE_INVOICE, runAt: this.now(), ownerRef: params.tenantId, reference: { type: RESERVATION_JOB_REFERENCE_TYPE, id: params.reservationId },
      payload: { tenantId: params.tenantId, reservationId: params.reservationId, invoiceId: params.invoiceId }, idempotencyKey: params.key, maxAttempts: INVOICE_JOB_MAX_ATTEMPTS,
    }, { transaction: params.transaction });
  }

  // What the worker runs for one `issue_invoice` job: the note, then its e-mail. Throws only to make the queue try again.
  async runJob(params: { readonly tenantId: string; readonly invoiceId: string; readonly attempts: number; readonly maxAttempts: number }): Promise<void> {
    const isLastAttempt = params.attempts >= params.maxAttempts;
    try {
      const result = await this.issue({ tenantId: params.tenantId, invoiceId: params.invoiceId, isLastAttempt });
      await this.deliver(result.invoice);
      if (result.shouldRetry) throw new Error(RETRY_SIGNAL);
    } catch (error: unknown) {
      // Fallback of the last run: the invoice must not stay `pending` with no job behind it. Rethrown so the queue records the failure too.
      if (isLastAttempt) await this.failAfterLastAttempt({ tenantId: params.tenantId, invoiceId: params.invoiceId });
      throw error;
    }
  }

  // Closes as `failed` (re-processable) only an invoice that is not authorized or cancelled; a note already authorized whose e-mail failed stays authorized.
  private async failAfterLastAttempt(params: { readonly tenantId: string; readonly invoiceId: string }): Promise<void> {
    const [failed] = await this.dependencies.database.update(serviceInvoices).set({ status: INVOICE_STATUS.FAILED, statusDescription: INVOICE_STATUS_TEXT.UNEXPECTED_FAILURE, updatedAt: this.now() })
      .where(and(eq(serviceInvoices.id, params.invoiceId), eq(serviceInvoices.tenantId, params.tenantId), notInArray(serviceInvoices.status, SETTLED_STATUSES))).returning();
    if (!failed) return;
    const [row] = await this.dependencies.database.select({ code: reservations.code }).from(reservations).where(eq(reservations.id, failed.reservationId));
    await this.notify({ invoice: failed, kind: INVOICE_NOTICE_KIND.FAILED, reservationCode: row?.code ?? '' });
  }

  // After an authorized note: the guest's e-mail (a missing address or a demo number sends nothing; the dedupe key makes a repeat a no-op).
  private async deliver(invoice: InvoiceRow): Promise<void> {
    if (invoice.status !== INVOICE_STATUS.AUTHORIZED) return;
    await this.dependencies.sendInvoiceMail({ tenantId: invoice.tenantId, reservationId: invoice.reservationId, invoice, hasPdf: invoice.pdfObjectKey !== null });
  }

  async issue(params: IssueParams): Promise<IssueResult> {
    const invoice = await this.load({ tenantId: params.tenantId, invoiceId: params.invoiceId });
    // Authorized or cancelled is done; a note of the earlier issuer (Asaas) is never issued again here.
    if (invoice.status === INVOICE_STATUS.AUTHORIZED || invoice.status === INVOICE_STATUS.CANCELLED || invoice.providerInvoiceId !== null) return { invoice, shouldRetry: false };
    const [row] = await this.dependencies.database.select().from(reservations).where(eq(reservations.id, invoice.reservationId));
    if (!row) throw new NotFoundError('Reserva');
    const readiness = await this.dependencies.settings.evaluate(params.tenantId);
    if (!readiness.isReady) return this.stop({ invoice, description: describeIssuanceBlock(readiness), reservationCode: row.code });
    const stopReason = await this.stopReasonOf({ invoice, environment: readiness.company.environment });
    if (stopReason) return this.stop({ invoice, description: stopReason, reservationCode: row.code });
    const dps = await this.reserveDpsNumber({ invoiceId: invoice.id, tenantId: params.tenantId });
    const company: IssuerCompany = { ...readiness.company, dpsSeries: dps.series };
    // An authorized answer already came for this invoice (the files did not make it): adopt the note by its own key, never issue again.
    if (invoice.accessKey) {
      const resumed = await this.recordAttempt({ invoice, environment: company.environment });
      return this.reconcile({ invoice: resumed, company, dpsNumber: dps.number, knownKey: invoice.accessKey, message: '', isLastAttempt: params.isLastAttempt, reservationCode: row.code, sent: undefined });
    }
    const taker = params.takerDocument === undefined ? await resolveTaker({ row, storedCpfOf: this.dependencies.storedCpfOf })
      : { document: params.takerDocument, name: row.guestName, email: row.guestEmail ?? undefined };
    if (!taker) return { invoice: await this.markNeedsDocument({ invoice, reservationCode: row.code }), shouldRetry: false };
    const attempted = await this.recordAttempt({ invoice, environment: company.environment });
    const outcome = await this.dependencies.issuer.issue({
      company, dpsNumber: dps.number, taker,
      service: {
        nationalTaxCode: readiness.settings.nationalTaxCode, municipalTaxCode: readiness.settings.municipalServiceCode || undefined, nbsCode: readiness.settings.nbsCode || undefined,
        description: invoice.serviceDescription ?? describeAutomaticService({ base: readiness.settings.serviceDescription, code: row.code, checkIn: row.checkIn, checkOut: row.checkOut }), amountCents: invoice.amountCents, issRatePercent: readiness.settings.issRate, isIssRetained: readiness.settings.isIssRetained,
        reform: readiness.settings.isIbsCbsGroupSent ? { operationIndicator: readiness.settings.operationIndicatorCode, taxSituation: readiness.settings.taxSituationCode, taxClassification: readiness.settings.taxClassificationCode, finalConsumer: readiness.settings.finalConsumerIndicator } : false,
      },
    });
    if (outcome.kind === 'authorized') return { invoice: await this.authorize({ invoice: attempted, accessKey: outcome.accessKey, number: outcome.number, xml: outcome.xml }), shouldRetry: false };
    if (outcome.kind === 'rejected') return { invoice: await this.reject({ invoice: attempted, code: outcome.code, message: outcome.message, reservationCode: row.code }), shouldRetry: false };
    return this.reconcile({ invoice: attempted, company, dpsNumber: dps.number, knownKey: outcome.accessKey, message: outcome.message, isLastAttempt: params.isLastAttempt, reservationCode: row.code, sent: { taker } });
  }

  // Why this invoice must not go to the issuer now, beyond the company's gate: it was tried in another environment, or its charge is a test one and the note would have fiscal value.
  private async stopReasonOf(params: { readonly invoice: InvoiceRow; readonly environment: FiscalEnvironment }): Promise<string | undefined> {
    const { invoice } = params;
    if (invoice.attempts > 0 && invoice.environment !== null && invoice.environment !== params.environment) return INVOICE_STATUS_TEXT.ENVIRONMENT_CHANGED;
    if (params.environment !== FISCAL_ENVIRONMENT.PRODUCTION || invoice.chargeId === null) return undefined;
    const isLive = await this.dependencies.isChargeLive({ tenantId: invoice.tenantId, chargeId: invoice.chargeId });
    return isLive ? undefined : ISSUANCE_BLOCK_TEXT[ISSUANCE_BLOCK.PAYMENT_TEST_MODE];
  }

  // Nothing goes to the issuer: the invoice is left `failed` with the reason (re-processable once fixed) and the team hears it.
  private async stop(params: { readonly invoice: InvoiceRow; readonly description: string; readonly reservationCode: string }): Promise<IssueResult> {
    const failed = await this.close({ invoice: params.invoice, status: INVOICE_STATUS.FAILED, description: params.description });
    await this.notify({ invoice: failed, kind: INVOICE_NOTICE_KIND.FAILED, reservationCode: params.reservationCode });
    return { invoice: failed, shouldRetry: false };
  }

  // The answer was ambiguous (or an authorized answer is being resumed): the note may exist. Find it by the access key (given, kept, or asked of the national system by the DPS number)
  // and adopt it only when it is ours (same value and taker); never issue a second one.
  private async reconcile(params: ReconcileParams): Promise<IssueResult> {
    const { invoice, company } = params;
    const accessKey = params.knownKey ?? await this.dependencies.issuer.findAccessKeyByDps({ company, dpsNumber: params.dpsNumber });
    const found = accessKey ? await this.dependencies.issuer.consult({ company, accessKey }) : undefined;
    if (found?.kind === 'authorized' || found?.kind === 'cancelled') {
      const refusal = this.refusalOfFound({ found, invoice, sent: params.sent });
      if (refusal) return this.stop({ invoice, description: refusal, reservationCode: params.reservationCode });
      if (found.kind === 'authorized') return { invoice: await this.authorize({ invoice, accessKey: found.accessKey, number: found.number, xml: found.xml }), shouldRetry: false };
      return { invoice: await this.close({ invoice, status: INVOICE_STATUS.CANCELLED, description: INVOICE_STATUS_TEXT.CANCELLED_FOUND, accessKey: found.accessKey }), shouldRetry: false };
    }
    if (!params.isLastAttempt) return { invoice: await this.close({ invoice, status: INVOICE_STATUS.PENDING, description: INVOICE_STATUS_TEXT.AMBIGUOUS_RETRY }), shouldRetry: true };
    return this.stop({ invoice, description: params.message || INVOICE_STATUS_TEXT.UNCONFIRMED, reservationCode: params.reservationCode });
  }

  // A note found by the DPS number that does not carry what this invoice sent belongs to someone else (the number was used): never adopted.
  private refusalOfFound(params: { readonly found: Extract<ConsultInvoiceOutcome, { readonly xml: string }>; readonly invoice: InvoiceRow; readonly sent: ReconcileParams['sent'] }): string | undefined {
    if (!params.sent) return undefined;
    const check = checkIssuedInvoice({ xml: params.found.xml, amountCents: params.invoice.amountCents, takerDocument: params.sent.taker.document });
    if (check === ISSUED_INVOICE_CHECK.MATCH) return undefined;
    logger.warn('note found by dps number not adopted', { invoiceId: params.invoice.id, check });
    return check === ISSUED_INVOICE_CHECK.MISMATCH ? INVOICE_STATUS_TEXT.DPS_NUMBER_TAKEN : INVOICE_STATUS_TEXT.FOUND_UNREADABLE;
  }

  // The access key and number are kept the moment the answer arrives (before any file is written): a failure in the bucket can only be resumed by that key.
  private async authorize(params: { readonly invoice: InvoiceRow; readonly accessKey: string | undefined; readonly number: string | undefined; readonly xml: string }): Promise<InvoiceRow> {
    const { storage, renderPdf } = this.dependencies;
    const accessKey = params.accessKey ?? params.invoice.accessKey;
    const number = params.number ?? params.invoice.number;
    await this.update(params.invoice.id, { accessKey, number, statusDescription: INVOICE_STATUS_TEXT.AUTHORIZED_STORING });
    const xmlKey = fileKeyOf(params.invoice.tenantId);
    await storage.put({ key: xmlKey, bytes: new TextEncoder().encode(params.xml), contentType: INVOICE_FILE_CONTENT_TYPE.xml });
    const pdfKey = await renderPdf({ tenantId: params.invoice.tenantId, xml: params.xml }).then(async (bytes) => {
      const key = fileKeyOf(params.invoice.tenantId);
      await storage.put({ key, bytes, contentType: INVOICE_FILE_CONTENT_TYPE.pdf });
      return key;
    }).catch((error: unknown) => {
      // The authorized XML is the legal document; the PDF is a convenience and can be drawn again later.
      logger.warn('invoice pdf not drawn', { invoiceId: params.invoice.id, error: error instanceof Error ? error.name : 'unknown' });
      return null;
    });
    return this.update(params.invoice.id, {
      status: INVOICE_STATUS.AUTHORIZED, statusDescription: null, rejectionCode: null, accessKey, number, xmlObjectKey: xmlKey, pdfObjectKey: pdfKey, authorizedAt: this.now(),
    });
  }

  private async reject(params: { readonly invoice: InvoiceRow; readonly code: string; readonly message: string; readonly reservationCode: string }): Promise<InvoiceRow> {
    const rejected = await this.update(params.invoice.id, { status: INVOICE_STATUS.REJECTED, statusDescription: params.message || null, rejectionCode: params.code.slice(0, 40) || null });
    await this.notify({ invoice: rejected, kind: INVOICE_NOTICE_KIND.REJECTED, reservationCode: params.reservationCode });
    return rejected;
  }

  private async markNeedsDocument(params: { readonly invoice: InvoiceRow; readonly reservationCode: string }): Promise<InvoiceRow> {
    const waiting = await this.update(params.invoice.id, { status: INVOICE_STATUS.NEEDS_TAKER_DOCUMENT, statusDescription: INVOICE_STATUS_TEXT.NEEDS_TAKER_DOCUMENT, rejectionCode: null });
    await this.notify({ invoice: waiting, kind: INVOICE_NOTICE_KIND.NEEDS_TAKER_DOCUMENT, reservationCode: params.reservationCode });
    return waiting;
  }

  private close(params: { readonly invoice: InvoiceRow; readonly status: InvoiceStatus; readonly description: string; readonly accessKey?: string }): Promise<InvoiceRow> {
    return this.update(params.invoice.id, { status: params.status, statusDescription: params.description, ...(params.accessKey ? { accessKey: params.accessKey } : {}) });
  }

  // The team hears once per invoice and situation (and once more after a new try that ends the same way, because the attempt count is in the key).
  private async notify(params: { readonly invoice: InvoiceRow; readonly kind: InvoiceNoticeKind; readonly reservationCode: string }): Promise<void> {
    await this.dependencies.notifyStaff(buildInvoiceNotice({ tenantId: params.invoice.tenantId, kind: params.kind, reservationCode: params.reservationCode, dedupeId: `${params.invoice.id}:${params.invoice.attempts}` }));
  }

  private async update(invoiceId: string, values: Partial<typeof serviceInvoices.$inferInsert>): Promise<InvoiceRow> {
    const [updated] = await this.dependencies.database.update(serviceInvoices).set({ ...values, updatedAt: this.now() }).where(eq(serviceInvoices.id, invoiceId)).returning();
    return updated as InvoiceRow;
  }

  private async recordAttempt(params: { readonly invoice: InvoiceRow; readonly environment: string }): Promise<InvoiceRow> {
    const [updated] = await this.dependencies.database.update(serviceInvoices).set({ attempts: sql`${serviceInvoices.attempts} + 1`, environment: params.environment, updatedAt: this.now() })
      .where(eq(serviceInvoices.id, params.invoice.id)).returning();
    return updated as InvoiceRow;
  }

  // The DPS number of an invoice is taken from the company's counter once and kept on the invoice: the counter moves in the same transaction (UPDATE ... RETURNING, so two
  // invoices never get the same number), and a retry finds the number already there. A transaction that fails gives the number back.
  async reserveDpsNumber(params: { readonly tenantId: string; readonly invoiceId: string }): Promise<{ readonly number: string; readonly series: string }> {
    return this.dependencies.database.transaction(async (transaction) => {
      const [current] = await transaction.select({ number: serviceInvoices.dpsNumber, series: serviceInvoices.dpsSeries }).from(serviceInvoices).where(eq(serviceInvoices.id, params.invoiceId)).for('update');
      if (current?.number && current.series) return { number: current.number, series: current.series };
      const [reserved] = await transaction.update(companyFiscalSettings).set({ nextDpsNumber: sql`${companyFiscalSettings.nextDpsNumber} + 1` })
        .where(eq(companyFiscalSettings.tenantId, params.tenantId)).returning({ number: sql<string>`(${companyFiscalSettings.nextDpsNumber} - 1)::text`, series: companyFiscalSettings.dpsSeries });
      if (!reserved) throw new NotFoundError('Dados fiscais');
      await transaction.update(serviceInvoices).set({ dpsNumber: reserved.number, dpsSeries: reserved.series }).where(eq(serviceInvoices.id, params.invoiceId));
      return reserved;
    });
  }

  private async load(params: { readonly tenantId: string; readonly invoiceId: string }): Promise<InvoiceRow> {
    const [row] = await this.dependencies.database.select().from(serviceInvoices).where(and(eq(serviceInvoices.id, params.invoiceId), eq(serviceInvoices.tenantId, params.tenantId)));
    if (!row) throw new NotFoundError(INVOICE_NOT_FOUND_LABEL);
    return row;
  }

  async listByReservation(params: { readonly tenantId: string; readonly reservationId: string }): Promise<InvoiceRow[]> {
    return this.dependencies.database.select().from(serviceInvoices)
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.reservationId, params.reservationId))).orderBy(desc(serviceInvoices.createdAt));
  }

  // The active issue_invoice job of each invoice (only ids are read from the payload): when it runs next and how many tries it has.
  async retrySchedulesOf(params: { readonly tenantId: string; readonly invoiceIds: readonly string[] }): Promise<ReadonlyMap<string, InvoiceRetrySchedule>> {
    if (params.invoiceIds.length === 0) return new Map();
    const rows = await this.dependencies.database.execute<{ invoice_id: string; attempts: number; max_attempts: number; next_run_at: Date | string }>(sql`
      SELECT payload->>'invoiceId' AS invoice_id, attempts, max_attempts, next_run_at FROM job_queue.jobs
      WHERE kind = ${RESERVATION_JOB_KIND.ISSUE_INVOICE} AND owner_ref = ${params.tenantId} AND status IN (${sql.join(ACTIVE_JOB_STATUSES.map((status) => sql`${status}`), sql`, `)})
        AND payload->>'invoiceId' IN (${sql.join(params.invoiceIds.map((id) => sql`${id}`), sql`, `)})
      ORDER BY next_run_at`);
    return new Map(rows.map((row) => [row.invoice_id, { attempts: Number(row.attempts), maxAttempts: Number(row.max_attempts), nextRunAt: new Date(row.next_run_at) }]));
  }

  // A refund or chargeback of a charge whose note is authorized: the team is told to cancel it (a note is never cancelled by itself).
  async warnIfReversed(charge: { readonly id: string; readonly tenantKey: string }): Promise<void> {
    const [invoice] = await this.dependencies.database.select().from(serviceInvoices)
      .where(and(eq(serviceInvoices.chargeId, charge.id), eq(serviceInvoices.tenantId, charge.tenantKey), eq(serviceInvoices.status, INVOICE_STATUS.AUTHORIZED)));
    if (!invoice) return;
    const [row] = await this.dependencies.database.select({ code: reservations.code }).from(reservations).where(eq(reservations.id, invoice.reservationId));
    await this.dependencies.notifyStaff(buildInvoiceNotice({ tenantId: invoice.tenantId, kind: INVOICE_NOTICE_KIND.CHARGE_REVERSED, reservationCode: row?.code ?? '', dedupeId: invoice.id }));
  }

  // A paid reservation was cancelled or refused while one of its notes is authorized: the team is told to ask the accountant (a note is never cancelled by itself).
  async warnIfReservationClosed(params: { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
    const authorized = await this.dependencies.database.select({ id: serviceInvoices.id }).from(serviceInvoices)
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.reservationId, params.reservationId), eq(serviceInvoices.status, INVOICE_STATUS.AUTHORIZED)));
    if (authorized.length === 0) return;
    const [row] = await this.dependencies.database.select({ code: reservations.code }).from(reservations).where(eq(reservations.id, params.reservationId));
    await this.dependencies.notifyStaff(buildInvoiceNotice({ tenantId: params.tenantId, kind: INVOICE_NOTICE_KIND.RESERVATION_CANCELLED, reservationCode: row?.code ?? '', dedupeId: params.reservationId }));
  }

  // "Emitir de novo": a person's own request, audited; a new durable job, the same DPS number.
  async requestReissue(params: ActorParams & { readonly invoiceId: string; readonly isOwner?: boolean; readonly confirmProduction?: boolean }): Promise<InvoiceRow> {
    const invoice = await this.load(params);
    const isReplacement = isReplaceableInvoice(invoice);
    if (!isReplacement && !isReissuableInvoice(invoice)) throw new InvoiceNotReissuableError();
    const readiness = await this.assertReady(params.tenantId);
    if (isReplacement) this.assertReplacementAllowed({ invoice, environment: readiness.environment, isOwner: params.isOwner === true, hasConfirmedProduction: params.confirmProduction === true });
    // A replacement keeps the taker of the note it replaces: the document is read from that note's own XML and goes straight to the issuer, never stored.
    const keptDocument = isReplacement ? await this.takerDocumentOfStoredNote(invoice) : undefined;
    const requested = await this.dependencies.database.transaction(async (transaction) => {
      // A replacement is a brand new note: nothing of the cancelled one stays (the audit keeps its key and number), and the DPS number is reserved again.
      const cleared = isReplacement ? { number: null, validationCode: null, pdfObjectKey: null, xmlObjectKey: null, accessKey: null, dpsSeries: null, dpsNumber: null, attempts: 0, authorizedAt: null, environment: readiness.environment } : {};
      const [pending] = await transaction.update(serviceInvoices).set({ ...cleared, status: INVOICE_STATUS.PENDING, statusDescription: null, rejectionCode: null, origin: INVOICE_ORIGIN.STAFF, requestedBy: params.actorId, updatedAt: this.now() })
        .where(and(eq(serviceInvoices.id, invoice.id), eq(serviceInvoices.status, invoice.status))).returning();
      if (!pending) throw new InvoiceNotReissuableError();
      if (!keptDocument) await this.scheduleJob({ transaction, tenantId: params.tenantId, reservationId: invoice.reservationId, invoiceId: invoice.id, key: `${RESERVATION_JOB_KIND.ISSUE_INVOICE}:${invoice.chargeId ?? invoice.id}:staff-${this.now().getTime()}` });
      await recordAudit({ executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.INVOICE_REISSUED, targetKind: INVOICE_AUDIT_TARGET, targetId: invoice.id, metadata: { fromStatus: invoice.status, reservationId: invoice.reservationId, ...(isReplacement ? { isReplacement: true, previousNumber: invoice.number, previousAccessKey: invoice.accessKey } : {}) } });
      return pending;
    });
    if (!keptDocument) return requested;
    const result = await this.issue({ tenantId: params.tenantId, invoiceId: invoice.id, isLastAttempt: true, takerDocument: keptDocument });
    await this.deliver(result.invoice);
    return result.invoice;
  }

  // What the manual-note screen needs: the reservation's value, what is already billed, and whether (and where) a note can go out now.
  async manualSuggestion(params: { readonly tenantId: string; readonly reservationId: string }): Promise<{ readonly reservationCode: string; readonly reservationValueCents: number; readonly invoicedCents: number; readonly environment: string | null; readonly canIssue: boolean; readonly block: string | null; readonly defaultDescription: string }> {
    const row = await this.loadReservation(params);
    const readiness = await this.dependencies.settings.evaluate(params.tenantId);
    const invoiced = await this.dependencies.database.select({ amountCents: serviceInvoices.amountCents }).from(serviceInvoices)
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.reservationId, params.reservationId), notInArray(serviceInvoices.status, [INVOICE_STATUS.CANCELLED, INVOICE_STATUS.REJECTED, INVOICE_STATUS.FAILED])));
    return {
      reservationCode: row.code, reservationValueCents: row.paymentTotalCents ?? row.discountedPriceCents ?? row.estimatedPriceCents ?? 0,
      invoicedCents: invoiced.reduce((sum, item) => sum + item.amountCents, 0), environment: readiness.isReady ? readiness.company.environment : null,
      canIssue: readiness.isReady, block: readiness.isReady ? null : describeIssuanceBlock(readiness), defaultDescription: readiness.isReady ? readiness.settings.serviceDescription : 'Hospedagem',
    };
  }

  private async loadReservation(params: { readonly tenantId: string; readonly reservationId: string }): Promise<typeof reservations.$inferSelect> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.id, params.reservationId), eq(reservations.tenantId, params.tenantId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  // A note the owner issues by hand, with no charge behind it (cash, a service outside the booking): the lines typed become the service text. Real notes need the owner's explicit confirmation.
  async requestManual(params: ActorParams & { readonly reservationId: string; readonly items: readonly ManualItem[]; readonly takerDocument?: string | undefined; readonly isOwner: boolean; readonly confirmProduction?: boolean | undefined }): Promise<InvoiceRow> {
    if (!params.isOwner) throw new ForbiddenError('Só o dono da empresa emite uma nota manual.');
    const reservation = await this.loadReservation(params);
    const readiness = await this.assertReady(params.tenantId);
    if (readiness.environment === FISCAL_ENVIRONMENT.PRODUCTION && params.confirmProduction !== true) {
      throw new ValidationError('Confirme que a nota é real, com valor fiscal', [{ path: 'confirmProduction', message: 'Confirmação obrigatória' }]);
    }
    const typed = params.takerDocument === undefined ? undefined : readTakerDocument(params.takerDocument);
    if (params.takerDocument !== undefined && !typed) throw new ValidationError('Informe um CPF ou CNPJ válido', [{ path: 'takerDocument', message: 'CPF ou CNPJ inválido' }]);
    if (!typed && !(await resolveTaker({ row: reservation, storedCpfOf: this.dependencies.storedCpfOf }))) {
      throw new ValidationError('Informe o CPF ou CNPJ de quem recebe a nota', [{ path: 'takerDocument', message: 'Documento obrigatório' }]);
    }
    const amountCents = totalOfManualItems(params.items);
    const created = await this.dependencies.database.transaction(async (transaction) => {
      const [invoice] = await transaction.insert(serviceInvoices).values({
        tenantId: params.tenantId, reservationId: params.reservationId, chargeId: null, status: INVOICE_STATUS.PENDING, amountCents, origin: INVOICE_ORIGIN.MANUAL, requestedBy: params.actorId,
        environment: readiness.environment, serviceDescription: describeManualItems(params.items), serviceItems: [...params.items],
      }).returning();
      if (!invoice) throw new InvoiceNotReissuableError();
      await recordAudit({ executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.INVOICE_MANUAL_REQUESTED, targetKind: INVOICE_AUDIT_TARGET, targetId: invoice.id, metadata: { reservationId: params.reservationId, amountCents, itemCount: params.items.length, environment: readiness.environment } });
      return invoice;
    });
    const result = await this.issue({ tenantId: params.tenantId, invoiceId: created.id, isLastAttempt: true, ...(typed ? { takerDocument: typed.digits } : {}) });
    await this.deliver(result.invoice);
    return result.invoice;
  }

  // A test note becomes a real one only when the owner says so; a real note never goes back to the test environment.
  private assertReplacementAllowed(params: { readonly invoice: InvoiceRow; readonly environment: string; readonly isOwner: boolean; readonly hasConfirmedProduction: boolean }): void {
    const { invoice, environment } = params;
    if (environment === FISCAL_ENVIRONMENT.PRODUCTION && !params.isOwner) throw new ForbiddenError('Só o dono da empresa emite uma nota real.');
    if (invoice.environment === FISCAL_ENVIRONMENT.PRODUCTION && environment !== FISCAL_ENVIRONMENT.PRODUCTION) throw new InvoiceNotReissuableError();
    const isTestToReal = invoice.environment !== FISCAL_ENVIRONMENT.PRODUCTION && environment === FISCAL_ENVIRONMENT.PRODUCTION;
    if (isTestToReal && !params.hasConfirmedProduction) throw new ValidationError('Confirme que a nota nova é real, com valor fiscal', [{ path: 'confirmProduction', message: 'Confirmação obrigatória' }]);
  }

  private async takerDocumentOfStoredNote(invoice: InvoiceRow): Promise<string | undefined> {
    try {
      const xml = invoice.xmlObjectKey ? await this.dependencies.storage.get(invoice.xmlObjectKey) : undefined;
      return xml ? takerDocumentOf(new TextDecoder().decode(xml)) : undefined;
    } catch {
      return undefined;
    }
  }

  // The guest gave the CPF in "Minha conta" (already sealed): the notes waiting for it go back to the queue, one durable job each.
  async requeueWaitingForGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly ip?: string | undefined }): Promise<number> {
    const waiting = await this.dependencies.database.select({ id: serviceInvoices.id, chargeId: serviceInvoices.chargeId, reservationId: serviceInvoices.reservationId })
      .from(serviceInvoices).innerJoin(reservations, eq(reservations.id, serviceInvoices.reservationId))
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId), eq(serviceInvoices.status, INVOICE_STATUS.NEEDS_TAKER_DOCUMENT)));
    for (const invoice of waiting) {
      await this.dependencies.database.transaction(async (transaction) => {
        const [pending] = await transaction.update(serviceInvoices).set({ status: INVOICE_STATUS.PENDING, statusDescription: null, updatedAt: this.now() })
          .where(and(eq(serviceInvoices.id, invoice.id), eq(serviceInvoices.status, INVOICE_STATUS.NEEDS_TAKER_DOCUMENT))).returning({ id: serviceInvoices.id });
        if (!pending) return;
        await this.scheduleJob({ transaction, tenantId: params.tenantId, reservationId: invoice.reservationId, invoiceId: invoice.id, key: `${RESERVATION_JOB_KIND.ISSUE_INVOICE}:${invoice.chargeId ?? invoice.id}:guest-${this.now().getTime()}` });
        await recordAudit({ executor: transaction, tenantId: params.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip, action: AUDIT_ACTION.INVOICE_REISSUED, targetKind: INVOICE_AUDIT_TARGET, targetId: invoice.id, metadata: { origin: 'guest_cpf' } });
      });
    }
    return waiting.length;
  }

  // The guest's CPF or CNPJ typed by the team goes straight to the issuer in this request (never stored, never in the job): a single try, and an answer that cannot be confirmed leaves the invoice `failed` for another go.
  async issueWithTypedDocument(params: ActorParams & { readonly invoiceId: string; readonly document: string }): Promise<InvoiceRow> {
    const invoice = await this.load(params);
    if (!isReissuableInvoice(invoice)) throw new InvoiceNotReissuableError();
    const document = readTakerDocument(params.document);
    if (!document) throw new ValidationError('Informe um CPF ou CNPJ válido', [{ path: 'document', message: 'CPF ou CNPJ inválido' }]);
    await this.assertReady(params.tenantId);
    await this.dependencies.database.transaction(async (transaction) => {
      // Compare-and-set: two people typing at once (or a job in the middle) leave only one of them through.
      const [taken] = await transaction.update(serviceInvoices).set({ status: INVOICE_STATUS.PENDING, statusDescription: null, rejectionCode: null, origin: INVOICE_ORIGIN.STAFF, requestedBy: params.actorId, updatedAt: this.now() })
        .where(and(eq(serviceInvoices.id, invoice.id), eq(serviceInvoices.status, invoice.status))).returning({ id: serviceInvoices.id });
      if (!taken) throw new InvoiceNotReissuableError();
      await recordAudit({ executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.INVOICE_TAKER_DOCUMENT_TYPED, targetKind: INVOICE_AUDIT_TARGET, targetId: invoice.id, metadata: { kind: document.kind } });
    });
    const result = await this.issue({ tenantId: params.tenantId, invoiceId: invoice.id, isLastAttempt: true, takerDocument: document.digits });
    await this.deliver(result.invoice);
    return result.invoice;
  }

  async cancel(params: ActorParams & { readonly invoiceId: string; readonly reason: string }): Promise<InvoiceRow> {
    const invoice = await this.load(params);
    const reason = params.reason.trim();
    if (invoice.status !== INVOICE_STATUS.AUTHORIZED || !invoice.accessKey) throw new InvoiceNotCancellableError();
    if (reason.length < INVOICE_CANCEL_REASON_MINIMUM_LENGTH) throw new ValidationError(`Explique o motivo em pelo menos ${INVOICE_CANCEL_REASON_MINIMUM_LENGTH} caracteres`, [{ path: 'reason', message: 'Motivo curto demais' }]);
    const current = await this.dependencies.settings.companyForTest(params.tenantId);
    if (!current) throw new InvoiceIssuanceBlockedError(ISSUANCE_BLOCK_TEXT.incomplete);
    // The note is cancelled where it was issued, whatever the company's environment is today.
    const company: IssuerCompany = { ...current, environment: (invoice.environment as FiscalEnvironment | null) ?? current.environment };
    const outcome = await this.dependencies.issuer.cancel({ company, accessKey: invoice.accessKey, reason });
    if (outcome.kind === 'unavailable') throw new InvoiceIssuerUnavailableError();
    if (outcome.kind === 'rejected') throw new ValidationError(outcome.message || 'O Sistema Nacional recusou o cancelamento.');
    const [cancelled] = await this.dependencies.database.update(serviceInvoices).set({ status: INVOICE_STATUS.CANCELLED, statusDescription: INVOICE_STATUS_TEXT.CANCELLED, updatedAt: this.now() })
      .where(and(eq(serviceInvoices.id, invoice.id), eq(serviceInvoices.status, INVOICE_STATUS.AUTHORIZED))).returning();
    if (!cancelled) throw new InvoiceNotCancellableError();
    await recordAudit({ executor: this.dependencies.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.INVOICE_CANCELLED, targetKind: INVOICE_AUDIT_TARGET, targetId: invoice.id, metadata: { reasonLength: reason.length } });
    return this.redrawCancelledPdf(cancelled);
  }

  // The PDF downloaded after a cancellation carries the CANCELADA stamp: drawn again from the stored authorized XML (left as it is) and written over the old PDF.
  // The note is already cancelled at the national system, so a drawing failure only keeps the earlier PDF.
  private async redrawCancelledPdf(invoice: InvoiceRow): Promise<InvoiceRow> {
    const { storage, renderPdf } = this.dependencies;
    try {
      const xml = invoice.xmlObjectKey ? await storage.get(invoice.xmlObjectKey) : undefined;
      if (!xml) return invoice;
      const bytes = await renderPdf({ tenantId: invoice.tenantId, xml: new TextDecoder().decode(xml), isCancelled: true });
      const key = invoice.pdfObjectKey ?? fileKeyOf(invoice.tenantId);
      await storage.put({ key, bytes, contentType: INVOICE_FILE_CONTENT_TYPE.pdf });
      return invoice.pdfObjectKey ? invoice : this.update(invoice.id, { pdfObjectKey: key });
    } catch (error: unknown) {
      logger.warn('cancelled invoice pdf not drawn', { invoiceId: invoice.id, error: error instanceof Error ? error.name : 'unknown' });
      return invoice;
    }
  }

  private async assertReady(tenantId: string): Promise<{ readonly environment: string }> {
    const readiness = await this.dependencies.settings.evaluate(tenantId);
    if (!readiness.isReady) throw new InvoiceIssuanceBlockedError(describeIssuanceBlock(readiness));
    return { environment: readiness.company.environment };
  }

  // The stored file of a note (authorized only), for the team, the guest and the e-mail link.
  async readFile(params: { readonly tenantId: string; readonly invoiceId: string; readonly kind: InvoiceFileKind; readonly reservationId?: string }): Promise<{ readonly bytes: Buffer; readonly invoice: InvoiceRow }> {
    const invoice = await this.load(params);
    if (params.reservationId !== undefined && invoice.reservationId !== params.reservationId) throw new NotFoundError(INVOICE_NOT_FOUND_LABEL);
    const key = params.kind === 'pdf' ? invoice.pdfObjectKey : invoice.xmlObjectKey;
    const bytes = key ? await this.dependencies.storage.get(key) : undefined;
    if (!bytes) throw new NotFoundError('Arquivo da nota fiscal');
    return { bytes, invoice };
  }
}
