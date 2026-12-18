// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestFiscalDocuments, reservations, serviceInvoices } from '@/infra/database/schema';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { ValidationError } from '@/shared/errors/AppError';
import { isValidCpf, normalizeCpf } from '@/shared/text/cpf';

import { INVOICE_STATUS } from './invoices.constant';

const FISCAL_PURPOSE = 'fiscal';
const CPF_MISMATCH_MESSAGE = 'O CPF não confere com o da sua conta.';

type Scope = { readonly tenantId: string; readonly guestAccountId: string };
type AccountCheck = (scope: Scope, cpfDigits: string) => Promise<boolean>;

// The guest's CPF kept for the NFS-e (legal obligation, LGPD art. 7, II), in clear (security.md §5), apart from the optional billing profile. Only a CPF with valid digits that matches the account's
// identity hash is written (never someone else's CPF on the account); it is never logged. The deletion request erases it only when no note was issued (art. 16, I: 5 years of fiscal retention).
export class GuestFiscalDocumentService {
  constructor(private readonly database: Database, private readonly isAccountCpf: AccountCheck, private readonly now: () => Date = () => new Date()) {}

  async keep(params: Scope & { readonly cpf: string; readonly ip?: string | undefined; readonly isTypedOnOrder?: boolean }): Promise<void> {
    const cpf = normalizeCpf(params.cpf);
    if (cpf.length !== 11 || !isValidCpf(cpf)) throw new ValidationError('CPF inválido', [{ path: 'cpf', message: 'CPF inválido' }]);
    if (!params.isTypedOnOrder && !(await this.isAccountCpf(params, cpf))) throw new ValidationError(CPF_MISMATCH_MESSAGE, [{ path: 'cpf', message: CPF_MISMATCH_MESSAGE }]);
    const [current] = await this.database.select({ id: guestFiscalDocuments.guestAccountId }).from(guestFiscalDocuments).where(this.rowOf(params));
    if (current) return;
    await this.database.transaction(async (transaction) => {
      await transaction.insert(guestFiscalDocuments).values({ guestAccountId: params.guestAccountId, tenantId: params.tenantId, purpose: FISCAL_PURPOSE, cpf, updatedAt: this.now() })
        .onConflictDoNothing({ target: guestFiscalDocuments.guestAccountId });
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip,
        action: AUDIT_ACTION.GUEST_FISCAL_DOCUMENT_CHANGED, targetKind: 'guest_account', targetId: params.guestAccountId, metadata: { change: 'kept' },
      });
    });
  }

  async read(scope: Scope): Promise<string | undefined> {
    const [row] = await this.database.select({ cpf: guestFiscalDocuments.cpf }).from(guestFiscalDocuments).where(this.rowOf(scope));
    return row?.cpf;
  }

  async has(scope: Scope): Promise<boolean> {
    const [row] = await this.database.select({ id: guestFiscalDocuments.guestAccountId }).from(guestFiscalDocuments).where(this.rowOf(scope));
    return row !== undefined;
  }

  // The deletion request: erased when no note exists for the account's reservations; kept (and the keeping recorded) when one does.
  async eraseOnRequest(scope: Scope): Promise<{ readonly isRetained: boolean }> {
    const owned = this.database.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.tenantId, scope.tenantId), eq(reservations.guestAccountId, scope.guestAccountId)));
    const [issued] = await this.database.select({ id: serviceInvoices.id }).from(serviceInvoices)
      .where(and(eq(serviceInvoices.tenantId, scope.tenantId), inArray(serviceInvoices.reservationId, owned), inArray(serviceInvoices.status, [INVOICE_STATUS.AUTHORIZED, INVOICE_STATUS.CANCELLED]))).limit(1);
    const isRetained = issued !== undefined;
    await this.database.transaction(async (transaction) => {
      if (!isRetained) {
        const removed = await transaction.delete(guestFiscalDocuments).where(this.rowOf(scope)).returning({ id: guestFiscalDocuments.guestAccountId });
        if (removed.length === 0) return;
      } else if (!(await this.has(scope))) return;
      await recordAudit({
        executor: transaction, tenantId: scope.tenantId, actorId: scope.guestAccountId, actorKind: AUDIT_ACTOR.GUEST,
        action: isRetained ? AUDIT_ACTION.GUEST_FISCAL_DOCUMENT_RETAINED : AUDIT_ACTION.GUEST_FISCAL_DOCUMENT_CHANGED, targetKind: 'guest_account', targetId: scope.guestAccountId,
        metadata: isRetained ? { reason: 'fiscal_retention_5_years' } : { change: 'erased' },
      });
    });
    return { isRetained };
  }

  private rowOf(scope: Scope) {
    return and(eq(guestFiscalDocuments.guestAccountId, scope.guestAccountId), eq(guestFiscalDocuments.tenantId, scope.tenantId));
  }
}
