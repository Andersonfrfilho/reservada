// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import { charges } from '@adatechnology/payment-module/schema';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { companyFiscalSettings, reservations, serviceInvoices, tenants } from '@/infra/database/schema';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { RESERVATION_CHARGE_PURPOSE } from '@/modules/payments/reservationCharge.constant';
import { reservationIdOfReference } from '@/modules/payments/paymentSettlement.service';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';

import { AsaasInvoiceError, type AsaasInvoiceGateway, type ProviderInvoice } from './asaasInvoiceGateway';
import { toFiscalSettingsView, type FiscalSettingsView } from './fiscalSettings.service';
import { INVOICE_FILE_KIND, PENDING_INVOICE_STATUSES, SERVICE_INVOICE_ORIGIN, SERVICE_INVOICE_STATUS, type InvoiceFileKind, type ServiceInvoiceOrigin } from './serviceInvoice.constant';
import { InvoiceNotAllowedError, InvoiceProviderRefusedError, InvoicesNotConfiguredError } from './serviceInvoice.errors';
import { buildInvoiceObservations, buildInvoiceTaxes, localDateOf } from './serviceInvoiceContent';

export type InvoiceRow = typeof serviceInvoices.$inferSelect;
type ChargeRow = typeof charges.$inferSelect;

type Dependencies = {
  readonly database: Database;
  readonly storage: ObjectStorage;
  readonly scheduler: () => ReservationJobScheduler;
  readonly gatewayOf: (tenantId: string) => Promise<AsaasInvoiceGateway | undefined>;
  readonly now?: (() => Date) | undefined;
};

const SYNC_DELAY_MILLISECONDS = 60_000;
// A charge that went to the provider: only these can carry a note there (counter payments are issued by the company directly).
const PROVIDER_PAYMENT_PREFIX = 'pay_';

export class InvoiceStillPendingError extends Error {
  constructor(readonly status: string) {
    super(`invoice still ${status}`);
  }
}

// One NFS-e per paid charge of a reservation (M6). The provider is the source of the note; this table follows it, and the files are copied to the private bucket.
export class ServiceInvoicesService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  // The charge module's approved hook: with automatic issuing on, the note is requested by itself (never for the security deposit, which is not revenue).
  async onChargeApproved(charge: Pick<ChargeRow, 'id' | 'tenantKey' | 'purpose' | 'reference'>): Promise<void> {
    if (charge.purpose === RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT) return;
    const settings = await this.settingsOf(charge.tenantKey);
    if (!settings.isAutoIssueEnabled || !settings.isReadyToIssue) return;
    await this.request({ tenantId: charge.tenantKey, chargeId: charge.id, origin: SERVICE_INVOICE_ORIGIN.AUTOMATIC });
  }

  async requestFromPanel(params: ActorParams & { readonly chargeId: string }): Promise<InvoiceRow> {
    const settings = await this.settingsOf(params.tenantId);
    if (!settings.isReadyToIssue) throw new InvoicesNotConfiguredError();
    const row = await this.request({ tenantId: params.tenantId, chargeId: params.chargeId, origin: SERVICE_INVOICE_ORIGIN.PANEL, actorId: params.actorId });
    await recordAudit({ executor: this.dependencies.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.SERVICE_INVOICE_REQUESTED, targetKind: 'reservation', targetId: row.reservationId, metadata: { invoiceId: row.id } });
    return row;
  }

  // The `issue_invoice` job: schedules the note at the provider (once; a failed one is sent again) and asks it to issue now.
  async issue(params: { readonly tenantId: string; readonly invoiceId: string }): Promise<void> {
    const row = await this.rowOf(params);
    if (row.providerInvoiceId && row.status !== SERVICE_INVOICE_STATUS.ERROR) return;
    const gateway = await this.gatewayOrFail(params.tenantId);
    const settings = await this.settingsOf(params.tenantId);
    const charge = await this.chargeOf({ tenantId: params.tenantId, chargeId: row.chargeId });
    const context = await this.reservationContextOf({ tenantId: params.tenantId, reservationId: row.reservationId });
    const scheduled = await gateway.schedule({
      paymentId: providerPaymentIdOf(charge), value: row.amountCents / 100, effectiveDate: localDateOf({ at: this.now(), timeZone: context.timeZone }),
      serviceDescription: settings.serviceDescription, observations: buildInvoiceObservations(context), municipalServiceCode: settings.municipalServiceCode,
      municipalServiceName: settings.municipalServiceName, taxes: buildInvoiceTaxes(settings),
    });
    await this.apply({ row, invoice: scheduled });
    const authorized = await gateway.authorize(scheduled.id).catch((error: unknown) => (error instanceof AsaasInvoiceError && !error.isTemporary ? undefined : Promise.reject(error)));
    if (authorized) await this.apply({ row: { ...row, providerInvoiceId: scheduled.id }, invoice: authorized });
    await this.scheduleSync({ tenantId: params.tenantId, row });
  }

  // The `sync_invoice` job (and the webhook): reads the note at the provider; while it still moves, the job tries again later.
  async sync(params: { readonly tenantId: string; readonly invoiceId: string }): Promise<InvoiceRow> {
    const row = await this.rowOf(params);
    if (!row.providerInvoiceId) return row;
    const gateway = await this.gatewayOrFail(params.tenantId);
    const updated = await this.apply({ row, invoice: await gateway.read(row.providerInvoiceId) });
    if (updated.status === SERVICE_INVOICE_STATUS.AUTHORIZED) await this.copyFiles({ row: updated, gateway, invoice: await gateway.read(row.providerInvoiceId) });
    if (PENDING_INVOICE_STATUSES.has(updated.status)) throw new InvoiceStillPendingError(updated.status);
    return updated;
  }

  async syncByProviderId(params: { readonly tenantId: string; readonly providerInvoiceId: string }): Promise<void> {
    const [row] = await this.dependencies.database.select().from(serviceInvoices).where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.providerInvoiceId, params.providerInvoiceId)));
    if (row) await this.scheduleSync({ tenantId: params.tenantId, row, isNow: true });
  }

  async cancel(params: ActorParams & { readonly invoiceId: string }): Promise<InvoiceRow> {
    const row = await this.rowOf({ tenantId: params.tenantId, invoiceId: params.invoiceId });
    if (row.status !== SERVICE_INVOICE_STATUS.AUTHORIZED || !row.providerInvoiceId) throw new InvoiceNotAllowedError('Só a nota emitida pode ser cancelada');
    const gateway = await this.gatewayOrFail(params.tenantId);
    const invoice = await gateway.cancel(row.providerInvoiceId).catch((error: unknown) => Promise.reject(error instanceof AsaasInvoiceError ? new InvoiceProviderRefusedError(error.descriptions.length > 0 ? error.descriptions : ['O Asaas não cancelou a nota']) : error));
    const updated = await this.apply({ row, invoice });
    await recordAudit({ executor: this.dependencies.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.SERVICE_INVOICE_CANCELLED, targetKind: 'reservation', targetId: row.reservationId, metadata: { invoiceId: row.id } });
    await this.scheduleSync({ tenantId: params.tenantId, row });
    return updated;
  }

  // A failed note is sent again from the panel (same row; the provider's previous attempt stays there as an error).
  async retry(params: ActorParams & { readonly invoiceId: string }): Promise<InvoiceRow> {
    const row = await this.rowOf({ tenantId: params.tenantId, invoiceId: params.invoiceId });
    if (row.status !== SERVICE_INVOICE_STATUS.ERROR) throw new InvoiceNotAllowedError('Só a nota com erro pode ser enviada de novo');
    const [updated] = await this.dependencies.database.update(serviceInvoices).set({ status: SERVICE_INVOICE_STATUS.REQUESTED, statusDescription: null, updatedAt: this.now() }).where(eq(serviceInvoices.id, row.id)).returning();
    await this.dependencies.scheduler().schedule({ kind: RESERVATION_JOB_KIND.ISSUE_INVOICE, tenantId: row.tenantId, reservationId: row.reservationId, runAt: this.now(), suffix: `${row.id}:retry:${this.now().getTime()}` });
    await recordAudit({ executor: this.dependencies.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.SERVICE_INVOICE_REQUESTED, targetKind: 'reservation', targetId: row.reservationId, metadata: { invoiceId: row.id, isRetry: true } });
    return updated ?? row;
  }

  // The provider refused the note for good (fiscal data, a city rule): the reason stays on the note for the team, who fixes it and sends again.
  async markRefused(params: { readonly tenantId: string; readonly invoiceId: string; readonly descriptions: readonly string[] }): Promise<void> {
    const reason = params.descriptions.join(' · ').slice(0, 500) || 'O Asaas recusou a nota';
    await this.dependencies.database.update(serviceInvoices).set({ status: SERVICE_INVOICE_STATUS.ERROR, statusDescription: reason, updatedAt: this.now() })
      .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.id, params.invoiceId)));
  }

  async fileOf(params: { readonly tenantId: string; readonly invoiceId: string; readonly kind: InvoiceFileKind }): Promise<{ readonly bytes: Buffer; readonly row: InvoiceRow } | undefined> {
    const row = await this.rowOf(params);
    const key = params.kind === INVOICE_FILE_KIND.PDF ? row.pdfObjectKey : row.xmlObjectKey;
    const bytes = key ? await this.dependencies.storage.get(key) : undefined;
    return bytes ? { bytes, row } : undefined;
  }

  async rowOf(params: { readonly tenantId: string; readonly invoiceId: string }): Promise<InvoiceRow> {
    const [row] = await this.dependencies.database.select().from(serviceInvoices).where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.id, params.invoiceId)));
    if (!row) throw new NotFoundError('Nota fiscal');
    return row;
  }

  private async request(params: { readonly tenantId: string; readonly chargeId: string; readonly origin: ServiceInvoiceOrigin; readonly actorId?: string | undefined }): Promise<InvoiceRow> {
    const charge = await this.chargeOf(params);
    const reservationId = reservationIdOfReference(charge.reference);
    if (!reservationId) throw new InvoiceNotAllowedError('Esta cobrança não é de uma reserva');
    if (charge.status !== CHARGE_STATUS.APPROVED) throw new InvoiceNotAllowedError('Só o pagamento recebido gera nota');
    if (charge.purpose === RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT) throw new InvoiceNotAllowedError('A caução não gera nota: não é receita');
    providerPaymentIdOf(charge);
    const [inserted] = await this.dependencies.database.insert(serviceInvoices).values({
      tenantId: params.tenantId, reservationId, chargeId: charge.id, status: SERVICE_INVOICE_STATUS.REQUESTED, amountCents: charge.amountCents - charge.refundedCents,
      origin: params.origin, requestedBy: params.actorId ?? null,
    }).onConflictDoNothing({ target: serviceInvoices.chargeId }).returning();
    if (!inserted) {
      const [existing] = await this.dependencies.database.select().from(serviceInvoices).where(eq(serviceInvoices.chargeId, charge.id));
      if (existing) return existing;
      throw new InvoiceNotAllowedError('Nota já pedida para este pagamento');
    }
    await this.dependencies.scheduler().schedule({ kind: RESERVATION_JOB_KIND.ISSUE_INVOICE, tenantId: params.tenantId, reservationId, runAt: this.now(), suffix: inserted.id });
    return inserted;
  }

  private async apply(params: { readonly row: InvoiceRow; readonly invoice: ProviderInvoice }): Promise<InvoiceRow> {
    const { invoice } = params;
    const isAuthorized = invoice.status === SERVICE_INVOICE_STATUS.AUTHORIZED;
    const [updated] = await this.dependencies.database.update(serviceInvoices).set({
      providerInvoiceId: invoice.id, status: invoice.status, statusDescription: invoice.statusDescription?.slice(0, 500) ?? null, number: invoice.number, validationCode: invoice.validationCode,
      ...(isAuthorized && !params.row.authorizedAt ? { authorizedAt: this.now() } : {}), updatedAt: this.now(),
    }).where(eq(serviceInvoices.id, params.row.id)).returning();
    return updated ?? params.row;
  }

  private async copyFiles(params: { readonly row: InvoiceRow; readonly gateway: AsaasInvoiceGateway; readonly invoice: ProviderInvoice }): Promise<void> {
    const { row, invoice } = params;
    const base = `tenants/${row.tenantId}/invoices/${row.id}`;
    const updates: Partial<InvoiceRow> = {};
    if (!row.pdfObjectKey && invoice.pdfUrl) {
      await this.dependencies.storage.put({ key: `${base}.pdf`, bytes: await params.gateway.download(invoice.pdfUrl), contentType: 'application/pdf' });
      updates.pdfObjectKey = `${base}.pdf`;
    }
    if (!row.xmlObjectKey && invoice.xmlUrl) {
      await this.dependencies.storage.put({ key: `${base}.xml`, bytes: await params.gateway.download(invoice.xmlUrl), contentType: 'application/xml' });
      updates.xmlObjectKey = `${base}.xml`;
    }
    if (Object.keys(updates).length > 0) await this.dependencies.database.update(serviceInvoices).set(updates).where(eq(serviceInvoices.id, row.id));
  }

  private async scheduleSync(params: { readonly tenantId: string; readonly row: InvoiceRow; readonly isNow?: boolean }): Promise<void> {
    const runAt = new Date(this.now().getTime() + (params.isNow ? 0 : SYNC_DELAY_MILLISECONDS));
    await this.dependencies.scheduler().schedule({ kind: RESERVATION_JOB_KIND.SYNC_INVOICE, tenantId: params.tenantId, reservationId: params.row.reservationId, runAt, suffix: `${params.row.id}:${runAt.getTime()}` });
  }

  private async settingsOf(tenantId: string): Promise<FiscalSettingsView> {
    const [row] = await this.dependencies.database.select().from(companyFiscalSettings).where(eq(companyFiscalSettings.tenantId, tenantId));
    return toFiscalSettingsView(row);
  }

  private async gatewayOrFail(tenantId: string): Promise<AsaasInvoiceGateway> {
    const gateway = await this.dependencies.gatewayOf(tenantId);
    if (!gateway) throw new InvoicesNotConfiguredError();
    return gateway;
  }

  private async chargeOf(params: { readonly tenantId: string; readonly chargeId: string }): Promise<ChargeRow> {
    const [charge] = await this.dependencies.database.select().from(charges).where(and(eq(charges.tenantKey, params.tenantId), eq(charges.id, params.chargeId)));
    if (!charge) throw new NotFoundError('Pagamento');
    return charge;
  }

  private async reservationContextOf(params: { readonly tenantId: string; readonly reservationId: string }) {
    const [row] = await this.dependencies.database.select({ code: reservations.code, packageName: reservations.packageName, checkIn: reservations.checkIn, checkOut: reservations.checkOut, timeZone: tenants.timezone })
      .from(reservations).innerJoin(tenants, eq(tenants.id, reservations.tenantId)).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }
}

function providerPaymentIdOf(charge: Pick<ChargeRow, 'providerPaymentId' | 'providerChargeId'>): string {
  const candidate = [charge.providerPaymentId, charge.providerChargeId].find((value) => value?.startsWith(PROVIDER_PAYMENT_PREFIX));
  if (!candidate) throw new InvoiceNotAllowedError('Pagamento feito fora do Asaas (no balcão): emita esta nota direto no emissor da prefeitura');
  return candidate;
}
