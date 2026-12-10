// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import type { StoredCharge } from '@adatechnology/payment-module';
import { and, asc, desc, eq, ne } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { companyFiscalSettings, serviceInvoices } from '@/infra/database/schema';
import { buildObjectKey } from '@/infra/storage/objectKey';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { RESERVATION_CHARGE_PURPOSE, RESERVATION_CHARGE_REFERENCE_PREFIX } from '@/modules/payments/reservationCharge.constant';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';
import { readLocalClock } from '@/shared/time/dates';

import { AsaasInvoiceError, type AsaasInvoiceClient, type ProviderInvoice } from './asaasInvoiceClient';
import {
  INVOICE_FILE_KIND, INVOICE_FILE_LINK_LIFETIME_MS, INVOICE_FILE_PATH, INVOICE_FILE_SIGNING_CONTEXT, INVOICE_ORIGIN, INVOICE_STATUS, INVOICE_STATUS_OF_PROVIDER,
  type InvoiceFileKind, type InvoiceOrigin, type InvoiceStatus,
} from './fiscal.constant';

const logger = createLogger('service-invoice');
const MINUTE_MS = 60_000;
export const INVOICE_SYNC_ATTEMPT_MINUTES: readonly number[] = [3, 10, 30, 120, 720, 1440];
const FINAL_STATUSES: ReadonlySet<string> = new Set([INVOICE_STATUS.AUTHORIZED, INVOICE_STATUS.CANCELED, INVOICE_STATUS.CANCELLATION_DENIED, INVOICE_STATUS.ERROR]);

type SettingsRow = typeof companyFiscalSettings.$inferSelect;
type InvoiceRow = typeof serviceInvoices.$inferSelect;

export type FiscalSettingsView = {
  readonly isAutoIssueEnabled: boolean;
  readonly municipalServiceCode: string;
  readonly municipalServiceName: string;
  readonly serviceDescription: string;
  readonly cnae: string;
  readonly isSimplesNacional: boolean;
  readonly issRate: number;
  readonly isIssRetained: boolean;
  readonly isReady: boolean;
};

export type FiscalSettingsInput = Omit<FiscalSettingsView, 'isReady'>;

export type IssuableCharge = { readonly chargeId: string; readonly purpose: string; readonly amountCents: number };

export type ServiceInvoiceView = {
  readonly id: string;
  readonly reservationId: string;
  readonly chargeId: string;
  readonly status: string;
  readonly statusDescription: string | null;
  readonly amountCents: number;
  readonly number: string | null;
  readonly origin: string;
  readonly hasPdf: boolean;
  readonly hasXml: boolean;
  readonly authorizedAt: string | null;
  readonly createdAt: string;
};

const DEFAULT_SETTINGS: FiscalSettingsInput = {
  isAutoIssueEnabled: false, municipalServiceCode: '', municipalServiceName: '', serviceDescription: '', cnae: '', isSimplesNacional: true, issRate: 0, isIssRetained: false,
};

function isReady(settings: FiscalSettingsInput): boolean {
  return settings.municipalServiceCode.trim() !== '' && settings.serviceDescription.trim() !== '';
}

function toSettingsView(row: SettingsRow | undefined): FiscalSettingsView {
  const base: FiscalSettingsInput = row
    ? {
      isAutoIssueEnabled: row.isAutoIssueEnabled, municipalServiceCode: row.municipalServiceCode, municipalServiceName: row.municipalServiceName, serviceDescription: row.serviceDescription,
      cnae: row.cnae, isSimplesNacional: row.isSimplesNacional, issRate: Number(row.issRate), isIssRetained: row.isIssRetained,
    }
    : DEFAULT_SETTINGS;
  return { ...base, isReady: isReady(base) };
}

function toView(row: InvoiceRow): ServiceInvoiceView {
  return {
    id: row.id, reservationId: row.reservationId, chargeId: row.chargeId, status: row.status, statusDescription: row.statusDescription, amountCents: row.amountCents, number: row.number,
    origin: row.origin, hasPdf: row.pdfObjectKey !== null, hasXml: row.xmlObjectKey !== null, authorizedAt: row.authorizedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
  };
}

type Dependencies = {
  readonly database: Database;
  readonly storage: ObjectStorage;
  readonly tenantsService: Pick<TenantsService, 'findById'>;
  readonly scheduler: ReservationJobScheduler;
  // The Asaas client of the company; undefined when the company has no Asaas connection.
  readonly clientOf: (tenantId: string) => Promise<AsaasInvoiceClient | undefined>;
  readonly listCharges: (params: { readonly tenantId: string; readonly reservationId: string }) => Promise<readonly StoredCharge[]>;
  readonly signingSecret: string;
  readonly now?: (() => Date) | undefined;
};

// One NFS-e per paid stay charge, issued through the company's own Asaas account (it holds the fiscal setup: city, certificate, taxes). The row is born "requested" in the same step that
// schedules the job; the job talks to Asaas and the INVOICE_* notices (read again from Asaas, never trusted) finish the story. Idempotent at every step.
export class ServiceInvoiceService {
  constructor(private readonly dependencies: Dependencies) {}

  async getSettings(tenantId: string): Promise<FiscalSettingsView> {
    const [row] = await this.dependencies.database.select().from(companyFiscalSettings).where(eq(companyFiscalSettings.tenantId, tenantId));
    return toSettingsView(row);
  }

  async saveSettings(params: { readonly tenantId: string; readonly actorId: string; readonly input: FiscalSettingsInput }): Promise<FiscalSettingsView> {
    const { tenantId, actorId, input } = params;
    if (input.isAutoIssueEnabled && !isReady(input)) throw new ValidationError('Para emitir sozinho, informe o código do serviço e a descrição da nota');
    const values = {
      isAutoIssueEnabled: input.isAutoIssueEnabled, municipalServiceCode: input.municipalServiceCode.trim(), municipalServiceName: input.municipalServiceName.trim(),
      serviceDescription: input.serviceDescription.trim(), cnae: input.cnae.trim(), isSimplesNacional: input.isSimplesNacional, issRate: input.issRate.toFixed(2),
      isIssRetained: input.isIssRetained, updatedBy: actorId, updatedAt: this.now(),
    };
    await this.dependencies.database.insert(companyFiscalSettings).values({ tenantId, ...values }).onConflictDoUpdate({ target: companyFiscalSettings.tenantId, set: values });
    return this.getSettings(tenantId);
  }

  // The notes of the reservation and the paid charges still without one (or whose note ended in error): what the "Emitir nota" button offers.
  async listForReservation(params: { readonly tenantId: string; readonly reservationId: string }): Promise<{ readonly invoices: ServiceInvoiceView[]; readonly issuable: IssuableCharge[] }> {
    const rows = await this.dependencies.database.select().from(serviceInvoices)
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.reservationId, params.reservationId))).orderBy(desc(serviceInvoices.createdAt));
    const covered = new Set(rows.filter((row) => row.status !== INVOICE_STATUS.ERROR || row.providerInvoiceId).map((row) => row.chargeId));
    const charges = await this.dependencies.listCharges(params);
    const issuable = charges.filter((charge) => charge.status === CHARGE_STATUS.APPROVED && earnsInvoice(charge) && !covered.has(charge.id))
      .map((charge) => ({ chargeId: charge.id, purpose: charge.purpose, amountCents: charge.amountCents }));
    return { invoices: rows.map(toView), issuable };
  }

  private async findCharge(params: { readonly tenantId: string; readonly reservationId: string; readonly chargeId: string }): Promise<StoredCharge | undefined> {
    return (await this.dependencies.listCharges(params)).find((charge) => charge.id === params.chargeId);
  }

  // Called when a charge is approved. Silent when the company did not ask for automatic notes or the charge is not one that earns a note.
  async requestAutomatically(charge: StoredCharge): Promise<void> {
    const reservationId = reservationOf(charge);
    if (!reservationId || !earnsInvoice(charge)) return;
    const settings = await this.getSettings(charge.tenantKey);
    if (!settings.isAutoIssueEnabled || !settings.isReady) return;
    await this.enqueue({ tenantId: charge.tenantKey, reservationId, charge, origin: INVOICE_ORIGIN.AUTO, requestedBy: null });
  }

  // The team's "Emitir nota" button (also the retry of a note that ended in error).
  async requestManually(params: { readonly tenantId: string; readonly actorId: string; readonly reservationId: string; readonly chargeId: string }): Promise<ServiceInvoiceView> {
    const charge = await this.findCharge(params);
    if (!charge || reservationOf(charge) !== params.reservationId) throw new NotFoundError('Cobrança');
    if (charge.status !== CHARGE_STATUS.APPROVED || !earnsInvoice(charge)) throw new ValidationError('Só um pagamento recebido pelo Asaas, da estadia, gera nota');
    const settings = await this.getSettings(params.tenantId);
    if (!settings.isReady) throw new ValidationError('Configure o serviço e a descrição da nota em Empresa > Pagamento antes de emitir');
    const row = await this.enqueue({ tenantId: params.tenantId, reservationId: params.reservationId, charge, origin: INVOICE_ORIGIN.MANUAL, requestedBy: params.actorId });
    return toView(row);
  }

  // The job: every note of the reservation still "requested" goes to Asaas. A permanent refusal ends in `error` with the reason in words; a temporary one is thrown for the queue to retry.
  async issueRequested(params: { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
    const rows = await this.dependencies.database.select().from(serviceInvoices)
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.reservationId, params.reservationId), eq(serviceInvoices.status, INVOICE_STATUS.REQUESTED))).orderBy(asc(serviceInvoices.createdAt));
    if (rows.length === 0) return;
    const client = await this.dependencies.clientOf(params.tenantId);
    for (const row of rows) {
      if (!client) {
        await this.fail(row, 'A conta do Asaas não está conectada');
        continue;
      }
      await this.issueOne({ client, row });
    }
  }

  // The notice or the follow-up job: Asaas is asked again for the note.
  async syncByProviderId(params: { readonly tenantId: string; readonly providerInvoiceId: string }): Promise<void> {
    const [row] = await this.dependencies.database.select().from(serviceInvoices)
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.providerInvoiceId, params.providerInvoiceId)));
    if (!row) return;
    await this.syncRow(row);
  }

  // The follow-up job of a reservation: returns whether some note is still moving (the job schedules another look).
  async syncReservation(params: { readonly tenantId: string; readonly reservationId: string }): Promise<{ readonly isPending: boolean }> {
    const rows = await this.dependencies.database.select().from(serviceInvoices)
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.reservationId, params.reservationId), ne(serviceInvoices.status, INVOICE_STATUS.REQUESTED)));
    let isPending = false;
    for (const row of rows) {
      if (FINAL_STATUSES.has(row.status) && (row.status !== INVOICE_STATUS.AUTHORIZED || row.pdfObjectKey)) continue;
      const refreshed = await this.syncRow(row).catch((error: unknown) => { logger.warn('invoice sync failed', { invoiceId: row.id, error: error instanceof Error ? error.name : 'unknown' }); return row; });
      if (!FINAL_STATUSES.has(refreshed.status) || (refreshed.status === INVOICE_STATUS.AUTHORIZED && !refreshed.pdfObjectKey)) isPending = true;
    }
    return { isPending };
  }

  async scheduleFollowUp(params: { readonly tenantId: string; readonly reservationId: string; readonly attempt: number }): Promise<void> {
    const minutes = INVOICE_SYNC_ATTEMPT_MINUTES[params.attempt];
    if (minutes === undefined) return;
    await this.dependencies.scheduler.schedule({
      kind: RESERVATION_JOB_KIND.SYNC_INVOICE, tenantId: params.tenantId, reservationId: params.reservationId, runAt: new Date(this.now().getTime() + minutes * MINUTE_MS), suffix: `a${params.attempt}`,
    });
  }

  async cancel(params: { readonly tenantId: string; readonly invoiceId: string }): Promise<ServiceInvoiceView> {
    const row = await this.rowOf(params);
    if (row.status !== INVOICE_STATUS.AUTHORIZED || !row.providerInvoiceId) throw new ValidationError('Só uma nota emitida pode ser cancelada');
    const client = await this.dependencies.clientOf(params.tenantId);
    if (!client) throw new ValidationError('A conta do Asaas não está conectada');
    try {
      await client.cancel(row.providerInvoiceId);
    } catch (error) {
      if (error instanceof AsaasInvoiceError) throw new ValidationError(error.message);
      throw error;
    }
    const [updated] = await this.dependencies.database.update(serviceInvoices).set({ status: INVOICE_STATUS.PROCESSING_CANCELLATION, updatedAt: this.now() }).where(eq(serviceInvoices.id, row.id)).returning();
    await this.scheduleFollowUp({ tenantId: params.tenantId, reservationId: row.reservationId, attempt: 0 });
    return toView(updated ?? row);
  }

  async linkOf(params: { readonly tenantId: string; readonly invoiceId: string; readonly kind: InvoiceFileKind }): Promise<{ readonly url: string }> {
    const row = await this.rowOf(params);
    if (!(params.kind === INVOICE_FILE_KIND.PDF ? row.pdfObjectKey : row.xmlObjectKey)) throw new NotFoundError('Arquivo da nota');
    const claims = { key: `${params.tenantId}:${row.id}:${params.kind}`, disposition: 'inline' as const, expiresAt: this.now().getTime() + INVOICE_FILE_LINK_LIFETIME_MS };
    return { url: `${INVOICE_FILE_PATH}/${createMediaToken({ secret: this.dependencies.signingSecret, context: INVOICE_FILE_SIGNING_CONTEXT, claims })}` };
  }

  async fileOf(token: string): Promise<{ readonly bytes: Buffer; readonly contentType: string; readonly fileName: string } | undefined> {
    const claims = readMediaToken({ secret: this.dependencies.signingSecret, context: INVOICE_FILE_SIGNING_CONTEXT, token, now: this.now().getTime() });
    const [tenantId, invoiceId, kind] = claims?.key.split(':') ?? [];
    if (!tenantId || !invoiceId || (kind !== INVOICE_FILE_KIND.PDF && kind !== INVOICE_FILE_KIND.XML)) return undefined;
    const row = await this.rowOf({ tenantId, invoiceId }).catch(() => undefined);
    const key = kind === INVOICE_FILE_KIND.PDF ? row?.pdfObjectKey : row?.xmlObjectKey;
    const bytes = key ? await this.dependencies.storage.get(key) : undefined;
    if (!row || !bytes) return undefined;
    return { bytes, contentType: kind === INVOICE_FILE_KIND.PDF ? 'application/pdf' : 'application/xml', fileName: `nota-${row.number ?? row.id.slice(0, 8)}.${kind}` };
  }

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  private async enqueue(params: { readonly tenantId: string; readonly reservationId: string; readonly charge: StoredCharge; readonly origin: InvoiceOrigin; readonly requestedBy: string | null }): Promise<InvoiceRow> {
    const { database } = this.dependencies;
    const [inserted] = await database.insert(serviceInvoices).values({
      tenantId: params.tenantId, reservationId: params.reservationId, chargeId: params.charge.id, status: INVOICE_STATUS.REQUESTED, amountCents: params.charge.amountCents, origin: params.origin, requestedBy: params.requestedBy,
    }).onConflictDoNothing({ target: serviceInvoices.chargeId }).returning();
    let row = inserted;
    if (!row) {
      const [existing] = await database.select().from(serviceInvoices).where(eq(serviceInvoices.chargeId, params.charge.id));
      if (!existing) throw new Error('service invoice vanished');
      // Only a note that ended in error is tried again; anything else already has its story.
      if (existing.status !== INVOICE_STATUS.ERROR || existing.providerInvoiceId) return existing;
      [row] = await database.update(serviceInvoices).set({ status: INVOICE_STATUS.REQUESTED, statusDescription: null, updatedAt: this.now() }).where(eq(serviceInvoices.id, existing.id)).returning();
    }
    if (!row) throw new Error('service invoice update returned nothing');
    await this.dependencies.scheduler.schedule({
      kind: RESERVATION_JOB_KIND.ISSUE_INVOICE, tenantId: params.tenantId, reservationId: params.reservationId, runAt: this.now(), suffix: `${params.charge.id}:${row.updatedAt.getTime()}`,
    });
    return row;
  }

  private async issueOne(params: { readonly client: AsaasInvoiceClient; readonly row: InvoiceRow }): Promise<void> {
    const { client, row } = params;
    const charge = await this.findCharge({ tenantId: row.tenantId, reservationId: row.reservationId, chargeId: row.chargeId });
    if (!charge?.providerPaymentId) return this.fail(row, 'Não achei o pagamento no Asaas');
    const settings = await this.getSettings(row.tenantId);
    if (!settings.isReady) return this.fail(row, 'Configure o serviço e a descrição da nota em Empresa > Pagamento');
    const tenant = await this.dependencies.tenantsService.findById(row.tenantId);
    const today = readLocalClock({ now: this.now(), timezone: tenant.timezone }).date;
    const externalReference = row.chargeId;
    try {
      const provider = (await client.findByPayment(charge.providerPaymentId, externalReference))
        ?? await client.schedule({
          payment: charge.providerPaymentId, externalReference, serviceDescription: settings.serviceDescription, value: charge.amountCents / 100, effectiveDate: today,
          municipalServiceCode: settings.municipalServiceCode, municipalServiceName: settings.municipalServiceName || settings.serviceDescription, updatePayment: false,
          taxes: { retainIss: settings.isIssRetained, iss: settings.issRate, cofins: 0, csll: 0, inss: 0, ir: 0, pis: 0 },
        });
      await this.apply(row, provider);
      // Issue now instead of waiting for the effective date; the notice or the follow-up job brings the result.
      if (provider.status === 'SCHEDULED') await client.authorize(provider.id).catch((error: unknown) => logger.warn('invoice not authorized yet', { invoiceId: row.id, error: error instanceof Error ? error.name : 'unknown' }));
      await this.scheduleFollowUp({ tenantId: row.tenantId, reservationId: row.reservationId, attempt: 0 });
    } catch (error) {
      if (error instanceof AsaasInvoiceError && error.isPermanent) return this.fail(row, error.message);
      throw error;
    }
  }

  private async syncRow(row: InvoiceRow): Promise<InvoiceRow> {
    if (!row.providerInvoiceId) return row;
    const client = await this.dependencies.clientOf(row.tenantId);
    if (!client) return row;
    return this.apply(row, await client.get(row.providerInvoiceId), client);
  }

  // Writes what Asaas says; a note authorized now copies its PDF and XML to the private bucket (only the keys stay in the row).
  private async apply(row: InvoiceRow, provider: ProviderInvoice, client?: AsaasInvoiceClient): Promise<InvoiceRow> {
    const status: InvoiceStatus = INVOICE_STATUS_OF_PROVIDER[provider.status] ?? row.status as InvoiceStatus;
    const files = status === INVOICE_STATUS.AUTHORIZED && client ? await this.copyFiles({ client, row, provider }) : {};
    const [updated] = await this.dependencies.database.update(serviceInvoices).set({
      providerInvoiceId: provider.id, status, statusDescription: provider.statusDescription?.slice(0, 500) ?? null, number: provider.number ?? row.number, validationCode: provider.validationCode ?? row.validationCode,
      authorizedAt: status === INVOICE_STATUS.AUTHORIZED ? row.authorizedAt ?? this.now() : row.authorizedAt, ...files, updatedAt: this.now(),
    }).where(eq(serviceInvoices.id, row.id)).returning();
    return updated ?? row;
  }

  private async copyFiles(params: { readonly client: AsaasInvoiceClient; readonly row: InvoiceRow; readonly provider: ProviderInvoice }): Promise<{ pdfObjectKey?: string; xmlObjectKey?: string }> {
    const { client, row, provider } = params;
    const stored: { pdfObjectKey?: string; xmlObjectKey?: string } = {};
    const copy = async (url: string | null, current: string | null, contentType: string): Promise<string | undefined> => {
      if (!url || current) return undefined;
      try {
        const file = await client.download(url);
        const key = buildObjectKey({ tenantId: row.tenantId, area: 'invoices' });
        await this.dependencies.storage.put({ key, bytes: file.bytes, contentType });
        return key;
      } catch (error) {
        logger.warn('invoice file not copied', { invoiceId: row.id, error: error instanceof Error ? error.name : 'unknown' });
        return undefined;
      }
    };
    const pdf = await copy(provider.pdfUrl, row.pdfObjectKey, 'application/pdf');
    const xml = await copy(provider.xmlUrl, row.xmlObjectKey, 'application/xml');
    if (pdf) stored.pdfObjectKey = pdf;
    if (xml) stored.xmlObjectKey = xml;
    return stored;
  }

  private async fail(row: InvoiceRow, reason: string): Promise<void> {
    await this.dependencies.database.update(serviceInvoices).set({ status: INVOICE_STATUS.ERROR, statusDescription: reason.slice(0, 500), updatedAt: this.now() }).where(eq(serviceInvoices.id, row.id));
    logger.warn('invoice not issued', { invoiceId: row.id });
  }

  private async rowOf(params: { readonly tenantId: string; readonly invoiceId: string }): Promise<InvoiceRow> {
    const [row] = await this.dependencies.database.select().from(serviceInvoices).where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.id, params.invoiceId)));
    if (!row) throw new NotFoundError('Nota fiscal');
    return row;
  }
}

function reservationOf(charge: StoredCharge): string | undefined {
  return charge.reference.startsWith(RESERVATION_CHARGE_REFERENCE_PREFIX) ? charge.reference.slice(RESERVATION_CHARGE_REFERENCE_PREFIX.length) : undefined;
}

// Money of the stay through Asaas: the security deposit is a guarantee (returned), not revenue, and a charge of another gateway has no Asaas payment to attach the note to.
function earnsInvoice(charge: StoredCharge): boolean {
  return charge.provider === 'asaas' && charge.providerPaymentId !== null && charge.purpose !== RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT;
}

