// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { companyCertificates } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';

import { CERTIFICATE_EXPIRING_DAYS } from './company.constant';
import { CertificateExpiredError } from './company.errors';
import type { CertificateStatus, CertificateSummary } from './company.types';
import type { CertificateVault } from './certificateVault';
import { parseCertificate } from './pkcs12Parser';

const MILLISECONDS_PER_DAY = 86_400_000;

export function describeValidity(params: { readonly validTo: Date; readonly now: Date }): { readonly status: CertificateStatus; readonly daysRemaining: number } {
  const daysRemaining = Math.floor((params.validTo.getTime() - params.now.getTime()) / MILLISECONDS_PER_DAY);
  if (params.validTo.getTime() <= params.now.getTime()) return { status: 'expired', daysRemaining: Math.min(daysRemaining, 0) };
  return { status: daysRemaining <= CERTIFICATE_EXPIRING_DAYS ? 'expiring' : 'valid', daysRemaining };
}

type CertificateRow = typeof companyCertificates.$inferSelect;

export class CertificateService {
  constructor(
    private readonly database: Database,
    private readonly vault: CertificateVault,
    private readonly findCompanyTaxId: (tenantId: string) => Promise<string | undefined>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  // For the provider's fiscal setup only (NFS-e by certificate): the opened file and password never leave that call.
  async openForProvider(tenantId: string): Promise<{ readonly pfx: Uint8Array; readonly password: string } | undefined> {
    const [row] = await this.database.select().from(companyCertificates).where(eq(companyCertificates.tenantId, tenantId));
    return row ? this.vault.open({ tenantId, sealedPfx: row.sealedPfx, sealedPassword: row.sealedPassword }) : undefined;
  }

  async getSummary(tenantId: string): Promise<CertificateSummary> {
    const [row] = await this.database.select().from(companyCertificates).where(eq(companyCertificates.tenantId, tenantId));
    if (!row) return { hasCertificate: false };
    return this.summarize({ row, companyTaxId: await this.findCompanyTaxId(tenantId) });
  }

  // The password is only used to open the file; it is sealed next to it and never read back by any route.
  async replace(params: ActorParams & { readonly bytes: Uint8Array; readonly password: string }): Promise<CertificateSummary> {
    const parsed = parseCertificate({ bytes: params.bytes, password: params.password });
    const now = this.now();
    if (parsed.validTo <= now || parsed.validFrom > now) throw new CertificateExpiredError({ validTo: parsed.validTo });
    const sealed = await this.vault.seal({ tenantId: params.tenantId, pfx: params.bytes, password: params.password });
    const values = { ...sealed, ...parsed, subjectTaxId: parsed.subjectTaxId ?? null, uploadedBy: params.actorId, uploadedAt: now, lastNotifiedMilestone: null };
    await this.database.transaction(async (transaction) => {
      const [previous] = await transaction.select({ tenantId: companyCertificates.tenantId }).from(companyCertificates).where(eq(companyCertificates.tenantId, params.tenantId)).for('update');
      await transaction.insert(companyCertificates).values({ tenantId: params.tenantId, ...values }).onConflictDoUpdate({ target: companyCertificates.tenantId, set: values });
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.COMPANY_CERTIFICATE_UPLOADED,
        targetKind: 'company_certificate', targetId: params.tenantId, metadata: { fingerprint: parsed.fingerprint, validTo: parsed.validTo.toISOString(), replaced: previous !== undefined },
      });
    });
    return this.getSummary(params.tenantId);
  }

  async remove(params: ActorParams): Promise<CertificateSummary> {
    await this.database.transaction(async (transaction) => {
      const removed = await transaction.delete(companyCertificates).where(eq(companyCertificates.tenantId, params.tenantId)).returning({ fingerprint: companyCertificates.fingerprint });
      if (removed.length === 0) throw new NotFoundError('Certificado');
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.COMPANY_CERTIFICATE_REMOVED,
        targetKind: 'company_certificate', targetId: params.tenantId, metadata: { fingerprint: removed[0]?.fingerprint },
      });
    });
    return { hasCertificate: false };
  }

  private summarize(params: { readonly row: CertificateRow; readonly companyTaxId: string | undefined }): CertificateSummary {
    const { row, companyTaxId } = params;
    return {
      hasCertificate: true, subjectName: row.subjectName, subjectTaxId: row.subjectTaxId, issuerName: row.issuerName, serialNumber: row.serialNumber,
      fingerprint: row.fingerprint, validFrom: row.validFrom.toISOString(), validTo: row.validTo.toISOString(), uploadedAt: row.uploadedAt.toISOString(),
      ...describeValidity({ validTo: row.validTo, now: this.now() }),
      matchesCompanyTaxId: row.subjectTaxId && companyTaxId ? row.subjectTaxId === companyTaxId : null,
    };
  }
}
