// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { companyFiscalSettings, companyProfiles } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';

import { AsaasInvoiceError, createAsaasInvoiceGateway, type AsaasInvoiceGateway, type MunicipalOptions } from './asaasInvoiceGateway';
import { InvoiceProviderRefusedError, InvoicesNotConfiguredError } from './serviceInvoice.errors';

export const fiscalSettingsSchema = z.object({
  isAutoIssueEnabled: z.boolean(),
  municipalServiceCode: z.string().trim().max(20),
  municipalServiceName: z.string().trim().max(200),
  serviceDescription: z.string().trim().max(500),
  cnae: z.string().trim().regex(/^\d{0,7}$/, 'CNAE tem 7 dígitos'),
  isSimplesNacional: z.boolean(),
  issRate: z.number().min(0).max(5),
  isIssRetained: z.boolean(),
  nbsCode: z.string().trim().max(20),
  taxSituationCode: z.string().trim().max(10),
  taxClassificationCode: z.string().trim().max(20),
  operationIndicatorCode: z.string().trim().max(20),
});
export type FiscalSettingsInput = z.infer<typeof fiscalSettingsSchema>;
export type FiscalSettingsView = FiscalSettingsInput & { readonly isReadyToIssue: boolean; readonly providerSyncedAt: string | null };

type SettingsRow = typeof companyFiscalSettings.$inferSelect;
type Dependencies = {
  readonly database: Database;
  readonly gatewayOf: (tenantId: string) => Promise<AsaasInvoiceGateway | undefined>;
  readonly certificateOf: (tenantId: string) => Promise<{ readonly pfx: Uint8Array; readonly password: string } | undefined>;
};

const DEFAULTS: FiscalSettingsInput = {
  isAutoIssueEnabled: false, municipalServiceCode: '', municipalServiceName: '', serviceDescription: '', cnae: '', isSimplesNacional: true, issRate: 0, isIssRetained: false,
  nbsCode: '', taxSituationCode: '', taxClassificationCode: '', operationIndicatorCode: '',
};

// The gateway of the company's Asaas account, or nothing when payments are not connected.
export async function invoiceGatewayOf(params: { readonly loadProviderConfig: (tenantId: string) => Promise<Parameters<typeof createAsaasInvoiceGateway>[0] | undefined>; readonly tenantId: string }): Promise<AsaasInvoiceGateway | undefined> {
  const config = await params.loadProviderConfig(params.tenantId);
  return config ? createAsaasInvoiceGateway(config) : undefined;
}

export function toFiscalSettingsView(row: SettingsRow | undefined): FiscalSettingsView {
  if (!row) return { ...DEFAULTS, isReadyToIssue: false, providerSyncedAt: null };
  const view: FiscalSettingsInput = {
    isAutoIssueEnabled: row.isAutoIssueEnabled, municipalServiceCode: row.municipalServiceCode, municipalServiceName: row.municipalServiceName, serviceDescription: row.serviceDescription,
    cnae: row.cnae, isSimplesNacional: row.isSimplesNacional, issRate: Number(row.issRate), isIssRetained: row.isIssRetained, nbsCode: row.nbsCode, taxSituationCode: row.taxSituationCode,
    taxClassificationCode: row.taxClassificationCode, operationIndicatorCode: row.operationIndicatorCode,
  };
  const isReadyToIssue = row.providerSyncedAt !== null && row.municipalServiceCode !== '' && row.municipalServiceName !== '' && row.serviceDescription !== '';
  return { ...view, isReadyToIssue, providerSyncedAt: row.providerSyncedAt?.toISOString() ?? null };
}

// The owner's fiscal setup (M6): what goes on every note and the one-time registration of the company's fiscal data at the provider.
export class FiscalSettingsService {
  constructor(private readonly dependencies: Dependencies) {}

  async get(tenantId: string): Promise<FiscalSettingsView> {
    return toFiscalSettingsView(await this.rowOf(tenantId));
  }

  async save(params: ActorParams & { readonly input: FiscalSettingsInput }): Promise<FiscalSettingsView> {
    const values = { ...params.input, issRate: params.input.issRate.toFixed(2), updatedBy: params.actorId, updatedAt: new Date() };
    await this.dependencies.database.insert(companyFiscalSettings).values({ tenantId: params.tenantId, ...values })
      .onConflictDoUpdate({ target: companyFiscalSettings.tenantId, set: values });
    await recordAudit({ executor: this.dependencies.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.FISCAL_SETTINGS_SAVED, targetKind: 'company', targetId: params.tenantId, metadata: { isAutoIssueEnabled: params.input.isAutoIssueEnabled } });
    return this.get(params.tenantId);
  }

  // What the company's city asks for (authentication by certificate, user or token; help texts), straight from the provider.
  async municipalOptions(tenantId: string): Promise<MunicipalOptions> {
    const gateway = await this.gatewayOrFail(tenantId);
    return this.translate(() => gateway.municipalOptions());
  }

  // Sends registration, regime and CNAE (and the A1 certificate when the city authenticates by it) to the provider; the company is then ready to issue.
  async registerAtProvider(params: ActorParams & { readonly rpsSerie?: string | undefined; readonly rpsNumber?: number | undefined }): Promise<FiscalSettingsView> {
    const gateway = await this.gatewayOrFail(params.tenantId);
    const settings = await this.get(params.tenantId);
    const [profile] = await this.dependencies.database.select().from(companyProfiles).where(eq(companyProfiles.tenantId, params.tenantId));
    const options = await this.translate(() => gateway.municipalOptions());
    const fields: Record<string, string> = { simplesNacional: String(settings.isSimplesNacional) };
    if (profile?.municipalRegistration) fields['municipalInscription'] = profile.municipalRegistration;
    if (profile?.email) fields['email'] = profile.email;
    if (settings.cnae) fields['cnae'] = settings.cnae;
    if (params.rpsSerie) fields['rpsSerie'] = params.rpsSerie;
    if (params.rpsNumber !== undefined) fields['rpsNumber'] = String(params.rpsNumber);
    const certificate = options['authenticationType'] === 'CERTIFICATE' ? await this.dependencies.certificateOf(params.tenantId) : undefined;
    if (options['authenticationType'] === 'CERTIFICATE' && !certificate) throw new InvoiceProviderRefusedError(['A prefeitura pede o certificado digital A1: envie em Empresa > Certificado']);
    await this.translate(() => gateway.saveFiscalInfo({ fields, certificate }));
    await this.dependencies.database.insert(companyFiscalSettings).values({ tenantId: params.tenantId, providerSyncedAt: new Date(), updatedBy: params.actorId })
      .onConflictDoUpdate({ target: companyFiscalSettings.tenantId, set: { providerSyncedAt: new Date(), updatedBy: params.actorId, updatedAt: new Date() } });
    await recordAudit({ executor: this.dependencies.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.FISCAL_SETTINGS_REGISTERED, targetKind: 'company', targetId: params.tenantId, metadata: { hasCertificate: certificate !== undefined } });
    return this.get(params.tenantId);
  }

  private async rowOf(tenantId: string): Promise<SettingsRow | undefined> {
    const [row] = await this.dependencies.database.select().from(companyFiscalSettings).where(eq(companyFiscalSettings.tenantId, tenantId));
    return row;
  }

  private async gatewayOrFail(tenantId: string): Promise<AsaasInvoiceGateway> {
    const gateway = await this.dependencies.gatewayOf(tenantId);
    if (!gateway) throw new InvoicesNotConfiguredError();
    return gateway;
  }

  private async translate<TResult>(work: () => Promise<TResult>): Promise<TResult> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof AsaasInvoiceError) throw new InvoiceProviderRefusedError(error.descriptions.length > 0 ? error.descriptions : [error.isTemporary ? 'O Asaas não respondeu. Tente de novo em instantes' : 'O Asaas recusou o pedido']);
      throw error;
    }
  }
}
