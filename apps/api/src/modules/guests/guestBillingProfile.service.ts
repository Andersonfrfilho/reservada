// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, guestBillingProfiles } from '@/infra/database/schema';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { maskCpfFromLastDigits } from '@/shared/text/cpf';

import type { GuestBillingVault } from './guestBillingVault';
import { hashGuestCpf, isSameDigest, lastCpfDigits } from './guestIdentity';

const logger = createLogger('guest-billing-profile');

export type BillingAddress = {
  readonly postalCode: string;
  readonly street: string;
  readonly number: string;
  readonly complement?: string | undefined;
  readonly district?: string | undefined;
  readonly city: string;
  readonly state: string;
};

// What the guest sees: the CPF only masked, the address as typed. `hasCpf` = a CPF is kept (the boleto form can be filled without asking again).
export type GuestBillingProfileView = { readonly hasCpf: boolean; readonly cpfMasked: string | null; readonly address: BillingAddress | null; readonly consentedAt: string | null };
export type ResolvedPayer = { readonly cpf?: string | undefined; readonly address?: BillingAddress | undefined };

type Scope = { readonly tenantId: string; readonly guestAccountId: string };
const CPF_MISMATCH_MESSAGE = 'O CPF não confere com o da sua conta. Para pagar com outro CPF, informe-o na hora de gerar o boleto, sem salvar.';

// The guest's saved CPF and billing address (to prefill the boleto form), sealed field by field, shown masked, never logged, erased on revoke and on the account deletion request.
// The CPF kept is always the account's own: a CPF that does not match the account's identity hash is never saved (the payer of one boleto may be someone else, but that stays one-off).
export class GuestBillingProfileService {
  constructor(private readonly database: Database, private readonly vault: GuestBillingVault, private readonly pepper: string, private readonly now: () => Date = () => new Date()) {}

  async view(scope: Scope): Promise<GuestBillingProfileView> {
    const [row] = await this.database.select().from(guestBillingProfiles).where(this.rowOf(scope));
    if (!row) return { hasCpf: false, cpfMasked: null, address: null, consentedAt: null };
    return {
      hasCpf: row.sealedCpf !== null, cpfMasked: row.sealedCpf !== null && row.cpfLastDigits ? maskCpfFromLastDigits(row.cpfLastDigits) : null,
      address: await this.readAddress(scope, row.sealedAddress), consentedAt: row.consentAt.toISOString(),
    };
  }

  // Plain values for filling one boleto; nothing here leaves the server except to the payment provider.
  async resolvePayer(scope: Scope): Promise<ResolvedPayer> {
    const [row] = await this.database.select().from(guestBillingProfiles).where(this.rowOf(scope));
    if (!row) return {};
    const cpf = row.sealedCpf === null ? undefined : await this.readCpf(scope, row.sealedCpf);
    const address = await this.readAddress(scope, row.sealedAddress);
    return { ...(cpf === undefined ? {} : { cpf }), ...(address === null ? {} : { address }) };
  }

  // The CPF typed must be the account's own (same identity hash the login uses); the address is free.
  async save(params: Scope & { readonly cpf?: string | undefined; readonly address?: BillingAddress | undefined; readonly ip?: string | undefined }): Promise<GuestBillingProfileView> {
    const account = await this.accountOf(params);
    if (params.cpf !== undefined && !this.isAccountCpf(account, params.cpf)) throw new ValidationError(CPF_MISMATCH_MESSAGE, [{ path: 'cpf', message: CPF_MISMATCH_MESSAGE }]);
    const [current] = await this.database.select().from(guestBillingProfiles).where(this.rowOf(params));
    const sealedCpf = params.cpf === undefined ? current?.sealedCpf ?? null : await this.vault.seal(params.cpf, { ...params, field: 'cpf' });
    const sealedAddress = params.address === undefined ? current?.sealedAddress ?? null : await this.vault.seal(JSON.stringify(params.address), { ...params, field: 'address' });
    const values = {
      sealedCpf, cpfLastDigits: params.cpf === undefined ? current?.cpfLastDigits ?? null : lastCpfDigits(params.cpf), sealedAddress, updatedAt: this.now(),
    };
    await this.database.transaction(async (transaction) => {
      await transaction.insert(guestBillingProfiles).values({ guestAccountId: params.guestAccountId, tenantId: params.tenantId, consentAt: current?.consentAt ?? this.now(), ...values })
        .onConflictDoUpdate({ target: guestBillingProfiles.guestAccountId, set: values });
      await this.audit(transaction, { ...params, change: 'saved' });
    });
    return this.view(params);
  }

  // After a boleto the guest asked to remember: a CPF typed is kept only when it is the account's own (someone else's CPF stays one-off, and so does the address typed with it).
  // Best effort: the boleto is already issued, so a failure here only means the guest types again next time.
  async rememberAfterBoleto(params: Scope & { readonly cpf?: string | undefined; readonly address?: BillingAddress | undefined; readonly keepAddress: boolean; readonly ip?: string | undefined }): Promise<void> {
    try {
      // The account's own CPF is kept on its own (it was given at sign-up to identify the guest; the form tells so and Perfil erases it); the address only when asked.
      // Someone else's CPF is never kept, and neither is the address typed with it.
      if (params.cpf !== undefined && !this.isAccountCpf(await this.accountOf(params), params.cpf)) return;
      const address = params.keepAddress ? params.address : undefined;
      if (params.cpf === undefined && address === undefined) return;
      await this.save({ ...params, address });
    } catch (error: unknown) {
      logger.warn('billing profile not kept after the boleto', { guestAccountId: params.guestAccountId, error: describeError(error) });
    }
  }

  // Revoke: everything goes at once.
  async remove(params: Scope & { readonly ip?: string | undefined }): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const removed = await transaction.delete(guestBillingProfiles).where(this.rowOf(params)).returning({ id: guestBillingProfiles.guestAccountId });
      if (removed.length > 0) await this.audit(transaction, { ...params, change: 'removed' });
    });
  }

  // The account deletion request erases it at once, without waiting for the team.
  async erase(scope: Scope): Promise<void> {
    await this.remove(scope);
  }

  isAccountCpf(account: { readonly phone: string; readonly cpfHash: string | null }, cpfDigits: string): boolean {
    return account.cpfHash !== null && isSameDigest(hashGuestCpf({ pepper: this.pepper, phone: account.phone, cpfDigits }), account.cpfHash);
  }

  async accountOf(scope: Scope): Promise<{ readonly id: string; readonly phone: string; readonly cpfHash: string | null }> {
    const [account] = await this.database.select({ id: guestAccounts.id, phone: guestAccounts.phone, cpfHash: guestAccounts.cpfHash }).from(guestAccounts)
      .where(and(eq(guestAccounts.id, scope.guestAccountId), eq(guestAccounts.tenantId, scope.tenantId)));
    if (!account) throw new NotFoundError('Conta');
    return account;
  }

  private rowOf(scope: Scope) {
    return and(eq(guestBillingProfiles.guestAccountId, scope.guestAccountId), eq(guestBillingProfiles.tenantId, scope.tenantId));
  }

  // A value that cannot be opened (key rotated, row moved) reads as "nothing kept": the guest simply types it again. The text is never logged.
  private async readCpf(scope: Scope, sealed: string): Promise<string | undefined> {
    try {
      return await this.vault.open(sealed, { ...scope, field: 'cpf' });
    } catch (error: unknown) {
      logger.warn('saved cpf could not be opened', { guestAccountId: scope.guestAccountId, error: describeError(error) });
      return undefined;
    }
  }

  private async readAddress(scope: Scope, sealed: string | null): Promise<BillingAddress | null> {
    if (sealed === null) return null;
    try {
      return JSON.parse(await this.vault.open(sealed, { ...scope, field: 'address' })) as BillingAddress;
    } catch (error: unknown) {
      logger.warn('saved address could not be opened', { guestAccountId: scope.guestAccountId, error: describeError(error) });
      return null;
    }
  }

  private async audit(executor: Parameters<typeof recordAudit>[0]['executor'], params: Scope & { readonly change: 'saved' | 'removed'; readonly ip?: string | undefined }): Promise<void> {
    await recordAudit({
      executor, tenantId: params.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip,
      action: AUDIT_ACTION.GUEST_BILLING_PROFILE_CHANGED, targetKind: 'guest_account', targetId: params.guestAccountId, metadata: { change: params.change },
    });
  }
}
