// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { companyFiscalSettings } from '@/infra/database/schema';
import type { CertificateService } from '@/modules/company/certificate.service';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { ValidationError } from '@/shared/errors/AppError';
import { isValidCnpj } from '@/shared/text/cnpj';

import type { FiscalSettingsInput } from './fiscalSettings.schema';
import { nfseNacionalSendsReformFields } from './nfseNacionalIssuer.adapter';
import { FISCAL_ENVIRONMENT, ISSUANCE_BLOCK, type FiscalEnvironment, type IssuanceBlock } from './invoices.constant';
import type { IssuerCompany } from './serviceInvoiceIssuer.port';

export type FiscalSettingsRow = typeof companyFiscalSettings.$inferSelect;

export type FiscalSettingsView = Omit<FiscalSettingsInput, 'confirmProduction' | 'nextDpsNumber'> & {
  // The DPS number the next note takes. Not named like the input field on purpose: a form that echoes what it read never sends it back as a (stale, lower) change.
  readonly upcomingDpsNumber: number;
  readonly isProductionConfirmed: boolean;
  readonly productionConfirmedAt: string | null;
  readonly hasCertificate: boolean;
  // What is missing for a note to go out, by field name; empty when the setup is complete.
  readonly missing: readonly string[];
  // Whether a paid charge would issue a note right now, and if not, why.
  readonly canIssue: boolean;
  readonly block: IssuanceBlock | null;
};

export type IssuanceReadiness =
  | { readonly isReady: true; readonly company: IssuerCompany; readonly settings: FiscalSettingsRow }
  | { readonly isReady: false; readonly block: IssuanceBlock; readonly missing?: readonly string[] };

const REQUIRED_FIELDS = ['municipalityIbgeCode', 'nationalTaxCode', 'serviceDescription'] as const;
const PRODUCTION_CONFIRMATION_MESSAGE = 'Para emitir em produção, confirme que as notas passam a ter valor fiscal.';
const DPS_NUMBER_BACKWARDS_MESSAGE = 'O próximo número da DPS só pode aumentar (números já usados não voltam).';

// The company's fiscal setup for the NFS-e Nacional. Never holds a secret: the certificate stays in its own vault.
export class FiscalSettingsService {
  constructor(
    private readonly database: Database,
    private readonly certificates: Pick<CertificateService, 'getSummary'>,
    private readonly findCompanyTaxId: (tenantId: string) => Promise<string | undefined>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  // Whether the payment gateway in use is in live mode; a production note (fiscal value) is never issued for test money. Unset = no gateway check.
  isPaymentLive?: ((tenantId: string) => Promise<boolean>) | undefined;

  async find(tenantId: string): Promise<FiscalSettingsRow | undefined> {
    const [row] = await this.database.select().from(companyFiscalSettings).where(eq(companyFiscalSettings.tenantId, tenantId));
    return row;
  }

  async get(tenantId: string): Promise<FiscalSettingsView> {
    const row = await this.find(tenantId) ?? (await this.ensure(tenantId));
    const readiness = await this.evaluate(tenantId);
    return this.view({ row, hasCertificate: await this.hasUsableCertificate(tenantId), readiness });
  }

  async save(params: ActorParams & { readonly input: FiscalSettingsInput }): Promise<FiscalSettingsView> {
    const { input, tenantId } = params;
    const current = await this.ensure(tenantId);
    const isProduction = input.environment === FISCAL_ENVIRONMENT.PRODUCTION;
    const wasConfirmed = current.environment === FISCAL_ENVIRONMENT.PRODUCTION && current.productionConfirmedAt !== null;
    if (isProduction && !wasConfirmed && input.confirmProduction !== true) throw new ValidationError(PRODUCTION_CONFIRMATION_MESSAGE, [{ path: 'confirmProduction', message: PRODUCTION_CONFIRMATION_MESSAGE }]);
    const isRaisingDpsNumber = input.nextDpsNumber !== undefined && input.nextDpsNumber !== current.nextDpsNumber;
    if (isRaisingDpsNumber && (input.nextDpsNumber ?? 0) < current.nextDpsNumber) throw new ValidationError(DPS_NUMBER_BACKWARDS_MESSAGE, [{ path: 'nextDpsNumber', message: DPS_NUMBER_BACKWARDS_MESSAGE }]);
    const values = {
      isAutoIssueEnabled: input.isAutoIssueEnabled, environment: input.environment, municipalityIbgeCode: input.municipalityIbgeCode, simplesOption: input.simplesOption, simplesRegime: input.simplesRegime,
      isSimplesNacional: input.simplesOption !== '1', nationalTaxCode: input.nationalTaxCode, nbsCode: input.nbsCode, municipalServiceCode: input.municipalServiceCode, serviceDescription: input.serviceDescription,
      issRate: input.issRate.toFixed(2), isIssRetained: input.isIssRetained, dpsSeries: input.dpsSeries, taxSituationCode: input.taxSituationCode, taxClassificationCode: input.taxClassificationCode,
      operationIndicatorCode: input.operationIndicatorCode, finalConsumerIndicator: input.finalConsumerIndicator, isIbsCbsGroupSent: input.isIbsCbsGroupSent, updatedBy: params.actorId, updatedAt: this.now(),
      productionConfirmedAt: !isProduction ? null : wasConfirmed ? current.productionConfirmedAt : this.now(),
      productionConfirmedBy: !isProduction ? null : wasConfirmed ? current.productionConfirmedBy : params.actorId,
    };
    await this.database.transaction(async (transaction) => {
      // GREATEST: a number reserved meanwhile by an issuance is never taken back.
      const counter = isRaisingDpsNumber ? { nextDpsNumber: sql`GREATEST(${companyFiscalSettings.nextDpsNumber}, ${input.nextDpsNumber})` } : {};
      await transaction.update(companyFiscalSettings).set({ ...values, ...counter }).where(eq(companyFiscalSettings.tenantId, tenantId));
      await recordAudit({
        executor: transaction, tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.COMPANY_FISCAL_SETTINGS_CHANGED, targetKind: 'company_fiscal_settings', targetId: tenantId,
        metadata: { environment: input.environment, isAutoIssueEnabled: input.isAutoIssueEnabled, changedFields: [...changedFields({ before: current, after: values }), ...(isRaisingDpsNumber ? ['nextDpsNumber'] : [])] },
      });
    });
    return this.get(tenantId);
  }

  // Records that a person tested the connection (the result text is never kept).
  async auditConnectionTest(params: ActorParams & { readonly ok: boolean }): Promise<void> {
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.COMPANY_FISCAL_CONNECTION_TESTED, targetKind: 'company_fiscal_settings', targetId: params.tenantId, metadata: { ok: params.ok } });
  }

  // The one gate every issuance goes through (the paid charge, the job, a person's "issue again"): off, incomplete, no usable certificate, production not confirmed
  // or production with the gateway in test mode = nothing goes out.
  async evaluate(tenantId: string): Promise<IssuanceReadiness> {
    const row = await this.find(tenantId);
    if (!row?.isAutoIssueEnabled) return { isReady: false, block: ISSUANCE_BLOCK.DISABLED };
    const taxId = await this.findCompanyTaxId(tenantId);
    const missing = missingFields(row);
    if (!taxId || !isValidCnpj(taxId) || missing.length > 0) return { isReady: false, block: ISSUANCE_BLOCK.INCOMPLETE, missing };
    if (!(await this.hasUsableCertificate(tenantId))) return { isReady: false, block: ISSUANCE_BLOCK.NO_CERTIFICATE };
    if (row.environment === FISCAL_ENVIRONMENT.PRODUCTION && row.productionConfirmedAt === null) return { isReady: false, block: ISSUANCE_BLOCK.PRODUCTION_UNCONFIRMED };
    if (row.environment === FISCAL_ENVIRONMENT.PRODUCTION && this.isPaymentLive && !(await this.isPaymentLive(tenantId))) return { isReady: false, block: ISSUANCE_BLOCK.PAYMENT_TEST_MODE };
    return { isReady: true, settings: row, company: this.companyOf({ row, taxId }) };
  }

  // The company the issuer talks about, for the connection test too (it does not need the auto-issue switch on).
  async companyForTest(tenantId: string): Promise<IssuerCompany | undefined> {
    const row = await this.find(tenantId);
    const taxId = await this.findCompanyTaxId(tenantId);
    if (!row || !taxId || !isValidCnpj(taxId) || row.municipalityIbgeCode === '') return undefined;
    return this.companyOf({ row, taxId });
  }

  // What stops the connection test, named exactly (undefined = nothing stops it).
  async connectionTestBlock(tenantId: string): Promise<string | undefined> {
    const row = await this.find(tenantId);
    const taxId = await this.findCompanyTaxId(tenantId);
    const missing: string[] = [];
    if (!row || row.municipalityIbgeCode === '') missing.push('Preencha o código IBGE do município e salve.');
    if (!taxId || !isValidCnpj(taxId)) missing.push('Cadastre um CNPJ válido em Empresa > Identificação.');
    if (!(await this.hasUsableCertificate(tenantId))) missing.push('Envie o certificado A1 em Empresa > Certificado.');
    return missing.length > 0 ? missing.join(' ') : undefined;
  }

  private companyOf(params: { readonly row: FiscalSettingsRow; readonly taxId: string }): IssuerCompany {
    const { row } = params;
    return {
      tenantId: row.tenantId, environment: row.environment as FiscalEnvironment, taxId: params.taxId, municipalityIbgeCode: row.municipalityIbgeCode,
      simplesOption: row.simplesOption as IssuerCompany['simplesOption'], simplesRegime: row.simplesRegime as IssuerCompany['simplesRegime'], dpsSeries: row.dpsSeries,
    };
  }

  private async hasUsableCertificate(tenantId: string): Promise<boolean> {
    const summary = await this.certificates.getSummary(tenantId);
    return summary.hasCertificate && summary.status !== 'expired';
  }

  private async ensure(tenantId: string): Promise<FiscalSettingsRow> {
    await this.database.insert(companyFiscalSettings).values({ tenantId }).onConflictDoNothing();
    return await this.find(tenantId) as FiscalSettingsRow;
  }

  private view(params: { readonly row: FiscalSettingsRow; readonly hasCertificate: boolean; readonly readiness: IssuanceReadiness }): FiscalSettingsView {
    const { row, readiness } = params;
    return {
      isAutoIssueEnabled: row.isAutoIssueEnabled, environment: row.environment as FiscalEnvironment, municipalityIbgeCode: row.municipalityIbgeCode,
      simplesOption: row.simplesOption as FiscalSettingsView['simplesOption'], simplesRegime: row.simplesRegime as FiscalSettingsView['simplesRegime'], nationalTaxCode: row.nationalTaxCode,
      nbsCode: row.nbsCode, municipalServiceCode: row.municipalServiceCode, serviceDescription: row.serviceDescription, issRate: Number(row.issRate), isIssRetained: row.isIssRetained,
      dpsSeries: row.dpsSeries, upcomingDpsNumber: row.nextDpsNumber, taxSituationCode: row.taxSituationCode, taxClassificationCode: row.taxClassificationCode, operationIndicatorCode: row.operationIndicatorCode,
      finalConsumerIndicator: row.finalConsumerIndicator as FiscalSettingsView['finalConsumerIndicator'], isIbsCbsGroupSent: row.isIbsCbsGroupSent,
      isProductionConfirmed: row.productionConfirmedAt !== null, productionConfirmedAt: row.productionConfirmedAt?.toISOString() ?? null, hasCertificate: params.hasCertificate,
      missing: missingFields(row), canIssue: readiness.isReady, block: readiness.isReady ? null : readiness.block,
    };
  }
}

// The IBS/CBS codes are a fiscal decision of the company (the SDK has no default since 0.11): where the layout sends the group, all four are asked for, and the
// Sefin refuses the group without an NBS (E0322). A company that turned the group off sends `ibscbs: false` and needs none of them.
const IBS_CBS_FIELDS = ['operationIndicatorCode', 'taxSituationCode', 'taxClassificationCode', 'finalConsumerIndicator'] as const;

function missingFields(row: FiscalSettingsRow): string[] {
  const missing: string[] = REQUIRED_FIELDS.filter((field) => row[field].trim() === '');
  if (!row.isIbsCbsGroupSent || !nfseNacionalSendsReformFields(row.environment as FiscalEnvironment)) return missing;
  if (row.nbsCode.trim() === '') missing.push('nbsCode');
  return [...missing, ...IBS_CBS_FIELDS.filter((field) => row[field].trim() === '')];
}

const TRACKED_FIELDS = ['isAutoIssueEnabled', 'environment', 'municipalityIbgeCode', 'simplesOption', 'simplesRegime', 'nationalTaxCode', 'nbsCode', 'municipalServiceCode', 'serviceDescription', 'issRate', 'isIssRetained', 'dpsSeries', 'taxSituationCode', 'taxClassificationCode', 'operationIndicatorCode', 'finalConsumerIndicator', 'isIbsCbsGroupSent'] as const;

// Names only: the audit trail says what changed, not to what.
function changedFields(params: { readonly before: FiscalSettingsRow; readonly after: Partial<Record<(typeof TRACKED_FIELDS)[number], unknown>> }): string[] {
  return TRACKED_FIELDS.filter((field) => params.before[field] !== params.after[field]);
}
