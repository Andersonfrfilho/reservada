// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash, randomBytes } from 'node:crypto';

import { and, eq, inArray, ne } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, guestSessions, reservations } from '@/infra/database/schema';
import type { MailService } from '@/modules/mail/mail.service';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import { describeDuration } from '@/modules/mail/mailText';
import { LOCKOUT_SCOPE, type LockoutSubject } from '@/modules/security/loginLockout.service';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';
import { isUniqueViolation } from '@/shared/text/publicCode';
import { canonicalPhone, canonicalPhoneSql } from '@/shared/text/formatters';
import { maskEmail } from '@/modules/security/securityAudit';

import { EMAIL_CHANGE_TTL_SECONDS, GUEST_CHALLENGE_KIND } from './guestAccount.constant';
import type { GuestPasswordAuthService } from './guestPasswordAuth.service';
import type { GuestChallengesService } from './guestChallenges.service';
import { PASSWORD_PROBLEM_MESSAGE, findPasswordProblem, hashGuestPassword, verifyGuestPassword } from './guestPassword';
import type { GuestPhoneVerificationService, PhoneVerificationStart } from './guestPhoneVerification.service';
import { BRAZIL_MOBILE, canonicalGuestPhone, hashGuestCpf, lastCpfDigits } from './guestIdentity';
import { CurrentPasswordInvalidError, GuestEmailAlreadyUsedError, GuestPhoneAlreadyUsedError, InvalidOrExpiredLinkError, PhoneInvalidError, WeakPasswordError } from './guests.errors';
import { toGuestMe, type GuestMe, type GuestRow, type GuestsService } from './guests.service';
import { normalizeCpf } from '@/shared/text/cpf';

const CONFIRM_EMAIL_CHANGE_PATH = '/conta/confirmar-novo-email';
const TOKEN_QUERY = 'token';
const RESERVATION_CODES_LIMIT = 5;

export type StaffGuestAccountView = { readonly isEmailVerified: boolean; readonly isPhoneVerified: boolean; readonly isLocked: boolean; readonly maskedCpf: string | null; readonly reservationCodes: readonly string[] };

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

// Same API names as the SDK user-module account use cases (changePassword, requestEmailChange, confirmEmailChange, changePhone, recoverAccount):
// moving guests to the SDK is an import change.
export class GuestAccountSelfService {
  // Set by the composition root: the new phone also becomes a customer, so the team finds the account by it.
  onPhoneChanged: ((account: GuestRow) => void) | undefined;

  constructor(
    private readonly database: Database, private readonly guests: GuestsService, private readonly challenges: GuestChallengesService,
    private readonly phoneVerification: GuestPhoneVerificationService, private readonly mail: MailService, private readonly pepper: string,
    private readonly passwordAuth: GuestPasswordAuthService,
  ) {}

  async updateName(params: { readonly tenantId: string; readonly guestId: string; readonly name: string }): Promise<GuestMe> {
    const [row] = await this.database.update(guestAccounts).set({ name: params.name }).where(and(eq(guestAccounts.id, params.guestId), eq(guestAccounts.tenantId, params.tenantId))).returning();
    if (!row) throw new NotFoundError('Conta');
    return toGuestMe(row);
  }

  async changePassword(params: { readonly tenantId: string; readonly guestId: string; readonly currentPassword: string; readonly newPassword: string; readonly keepSessionToken?: string | undefined; readonly ip?: string | undefined }): Promise<void> {
    const row = await this.assertCurrentPassword(params);
    const problem = findPasswordProblem({ password: params.newPassword, phone: row.phone, email: row.email ?? undefined });
    if (problem) throw new WeakPasswordError(PASSWORD_PROBLEM_MESSAGE[problem]);
    const passwordHash = await hashGuestPassword(params.newPassword);
    await this.database.transaction(async (transaction) => {
      await transaction.update(guestAccounts).set({ passwordHash }).where(eq(guestAccounts.id, row.id));
      const keepHash = params.keepSessionToken ? sha256(params.keepSessionToken) : undefined;
      await transaction.delete(guestSessions).where(keepHash ? and(eq(guestSessions.guestId, row.id), ne(guestSessions.tokenHash, keepHash)) : eq(guestSessions.guestId, row.id));
    });
    await this.audit({ tenantId: params.tenantId, guestId: row.id, action: AUDIT_ACTION.GUEST_PASSWORD_CHANGED, ip: params.ip });
    await this.notifyAccount({ row, templateKey: MAIL_TEMPLATE_KEY.GUEST_PASSWORD_CHANGED, label: 'Ver minha conta' });
  }

  // The account keeps the old e-mail until the link sent to the NEW address is opened.
  async requestEmailChange(params: { readonly tenantId: string; readonly guestId: string; readonly currentPassword: string; readonly newEmail: string; readonly ip?: string | undefined }): Promise<void> {
    const row = await this.assertCurrentPassword(params);
    const newEmail = params.newEmail.trim().toLowerCase();
    await this.assertEmailFree({ tenantId: params.tenantId, email: newEmail, guestId: row.id });
    const rawToken = randomBytes(32).toString('hex');
    const now = new Date();
    const challenge = await this.challenges.issue({
      tenantId: params.tenantId, guestId: row.id, kind: GUEST_CHALLENGE_KIND.EMAIL_CHANGE, secretHash: sha256(rawToken), target: newEmail, now, expiresAt: new Date(now.getTime() + EMAIL_CHANGE_TTL_SECONDS * 1000),
    });
    await this.mail.sendAccountMail({
      tenantId: params.tenantId, recipientId: challenge.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_EMAIL_CHANGE_CONFIRMATION, dedupeKey: `mail:email-change:${challenge.id}`,
      variables: { guestFirstName: firstNameOf(row.name), expiresText: describeDuration({ seconds: EMAIL_CHANGE_TTL_SECONDS, locale: row.locale }) }, button: { label: 'Confirmar novo e-mail', url: `${this.mail.siteUrl(CONFIRM_EMAIL_CHANGE_PATH)}?${TOKEN_QUERY}=${rawToken}` },
    });
  }

  async confirmEmailChange(params: { readonly tenantId: string; readonly token: string; readonly ip?: string | undefined }): Promise<void> {
    const now = new Date();
    const consumed = await this.challenges.consumeBySecret({ tenantId: params.tenantId, kind: GUEST_CHALLENGE_KIND.EMAIL_CHANGE, secretHash: sha256(params.token), now });
    if (!consumed) throw new InvalidOrExpiredLinkError();
    const [before] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.id, consumed.guestId), eq(guestAccounts.tenantId, params.tenantId)));
    if (!before) throw new InvalidOrExpiredLinkError();
    await this.assertEmailFree({ tenantId: params.tenantId, email: consumed.target, guestId: before.id });
    await this.database.update(guestAccounts).set({ email: consumed.target, emailVerifiedAt: now }).where(eq(guestAccounts.id, before.id))
      .catch((error: unknown) => { throw isUniqueViolation(error) ? new GuestEmailAlreadyUsedError() : error; });
    await this.audit({ tenantId: params.tenantId, guestId: before.id, action: AUDIT_ACTION.GUEST_EMAIL_CHANGED, ip: params.ip });
    if (before.email) await this.warnOldEmail({ before, newEmail: consumed.target, now });
  }

  // Phone: current password, a valid BR mobile, unique per company. The CPF is asked again because the stored hash binds phone + CPF.
  async changePhone(params: { readonly tenantId: string; readonly guestId: string; readonly currentPassword: string; readonly phone: string; readonly cpf: string; readonly ip?: string | undefined }): Promise<{ readonly guest: GuestMe; readonly verification: PhoneVerificationStart }> {
    const row = await this.assertCurrentPassword(params);
    const phone = canonicalGuestPhone(params.phone);
    if (!phone || !BRAZIL_MOBILE.test(phone)) throw new PhoneInvalidError();
    const identity = this.guests.resolveIdentity({ tenantId: params.tenantId, phone: row.phone, cpf: params.cpf });
    if (!this.guests.matches(row, identity)) await this.rejectCurrent({ row });
    if (phone === row.phone) return { guest: toGuestMe(row), verification: await this.phoneVerification.start({ tenantId: params.tenantId, guestId: row.id, phone, now: new Date() }) };
    const [owner] = await this.database.select({ id: guestAccounts.id }).from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.phone, phone)));
    if (owner && owner.id !== row.id) throw new GuestPhoneAlreadyUsedError();
    const cpfDigits = normalizeCpf(params.cpf);
    const [updated] = await this.database.update(guestAccounts).set({
      phone, phoneVerifiedAt: null, cpfHash: hashGuestCpf({ pepper: this.pepper, phone, cpfDigits }), cpfLastDigits: lastCpfDigits(cpfDigits),
    }).where(eq(guestAccounts.id, row.id)).returning().catch((error: unknown) => { throw isUniqueViolation(error) ? new GuestPhoneAlreadyUsedError() : error; });
    if (!updated) throw new NotFoundError('Conta');
    // Reservations stay linked to the account; the WhatsApp lookups read the reservation's phone, so the open ones follow the new number.
    await this.database.update(reservations).set({ guestPhone: phone })
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, row.id), inArray(reservations.status, ['pending', 'awaiting_payment', 'payment_confirming', 'confirmed'])));
    this.onPhoneChanged?.(updated);
    const verification = await this.phoneVerification.start({ tenantId: params.tenantId, guestId: row.id, phone, now: new Date() });
    await this.audit({ tenantId: params.tenantId, guestId: row.id, action: AUDIT_ACTION.GUEST_PHONE_CHANGED, ip: params.ip });
    await this.notifyAccount({ row: updated, templateKey: MAIL_TEMPLATE_KEY.GUEST_PHONE_CHANGED, label: 'Ver minha conta' });
    return { guest: toGuestMe(updated), verification };
  }

  // Assisted recovery by the team (customers:write): identity was checked off-line. Records who acted and what, never the values.
  async recoverAccount(params: { readonly tenantId: string; readonly guestId: string; readonly actorId: string; readonly email?: string | undefined; readonly unlock?: boolean | undefined; readonly ip?: string | undefined }): Promise<void> {
    const row = await this.findOwned(params);
    const isEmailUpdated = params.email !== undefined && params.email.toLowerCase() !== row.email;
    if (isEmailUpdated && params.email) {
      const email = params.email.trim().toLowerCase();
      await this.assertEmailFree({ tenantId: params.tenantId, email, guestId: row.id });
      await this.database.transaction(async (transaction) => {
        await transaction.update(guestAccounts).set({ email, emailVerifiedAt: null }).where(eq(guestAccounts.id, row.id));
        await transaction.delete(guestSessions).where(eq(guestSessions.guestId, row.id));
      }).catch((error: unknown) => { throw isUniqueViolation(error) ? new GuestEmailAlreadyUsedError() : error; });
    }
    if (isEmailUpdated || params.unlock) await this.clearLockouts({ tenantId: params.tenantId, row });
    // The link goes to the NEW address: whoever has it creates the password; the old address gets nothing.
    if (isEmailUpdated && params.email) await this.passwordAuth.requestPasswordReset({ tenantId: params.tenantId, email: params.email });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, actorKind: AUDIT_ACTOR.STAFF, action: AUDIT_ACTION.GUEST_ACCOUNT_RECOVERED,
      targetKind: 'guest', targetId: row.id, ip: params.ip, metadata: { isEmailUpdated, isUnlocked: isEmailUpdated || params.unlock === true, isResetSent: isEmailUpdated },
    });
  }

  async phoneOf(params: { readonly tenantId: string; readonly guestId: string }): Promise<string> {
    return (await this.findOwned(params)).phone;
  }

  async viewForStaff(params: { readonly tenantId: string; readonly phones: readonly string[] }): Promise<(StaffGuestAccountView & { readonly guestId: string }) | undefined> {
    if (params.phones.length === 0) return undefined;
    const [row] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), inArray(canonicalPhoneSql(guestAccounts.phone), params.phones))).limit(1);
    if (!row) return undefined;
    const codes = await this.database.select({ code: reservations.code }).from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, row.id))).limit(RESERVATION_CODES_LIMIT);
    const isLocked = await this.isLocked({ tenantId: params.tenantId, row });
    return { guestId: row.id, isEmailVerified: row.emailVerifiedAt !== null, isPhoneVerified: row.phoneVerifiedAt !== null, isLocked, maskedCpf: row.cpfLastDigits ? `•••.•••.•••-${row.cpfLastDigits.slice(-2)}` : null, reservationCodes: codes.map((item) => item.code) };
  }

  // Wrong current password counts in the same progressive lockout as the login (phone subject) and answers 403.
  private async assertCurrentPassword(params: { readonly tenantId: string; readonly guestId: string; readonly currentPassword: string }): Promise<GuestRow> {
    const row = await this.findOwned(params);
    await this.guests.lockout.assertNotLocked(this.phoneSubject({ tenantId: params.tenantId, row }));
    const isValid = row.passwordHash ? await verifyGuestPassword({ password: params.currentPassword, hash: row.passwordHash }) : false;
    if (!isValid) await this.rejectCurrent({ row });
    return row;
  }

  private async rejectCurrent(params: { readonly row: GuestRow }): Promise<never> {
    await this.guests.lockout.registerFailure(this.phoneSubject({ tenantId: params.row.tenantId, row: params.row }));
    throw new CurrentPasswordInvalidError();
  }

  private async findOwned(params: { readonly tenantId: string; readonly guestId: string }): Promise<GuestRow> {
    const [row] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.id, params.guestId), eq(guestAccounts.tenantId, params.tenantId)));
    if (!row) throw new NotFoundError('Conta');
    return row;
  }

  private phoneSubject(params: { readonly tenantId: string; readonly row: GuestRow }): LockoutSubject {
    return { tenantId: params.tenantId, scope: LOCKOUT_SCOPE.GUEST, identifier: canonicalPhone(params.row.phone) };
  }

  private async clearLockouts(params: { readonly tenantId: string; readonly row: GuestRow }): Promise<void> {
    await this.guests.lockout.clear(this.phoneSubject(params));
    if (params.row.email) await this.guests.lockout.clear({ tenantId: params.tenantId, scope: LOCKOUT_SCOPE.GUEST, identifier: `email:${params.row.email}` });
  }

  private async isLocked(params: { readonly tenantId: string; readonly row: GuestRow }): Promise<boolean> {
    return this.guests.lockout.assertNotLocked(this.phoneSubject(params)).then(() => false, () => true);
  }

  private async assertEmailFree(params: { readonly tenantId: string; readonly email: string; readonly guestId: string }): Promise<void> {
    const [owner] = await this.database.select({ id: guestAccounts.id }).from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.email, params.email)));
    if (owner && owner.id !== params.guestId) throw new GuestEmailAlreadyUsedError();
  }

  private async warnOldEmail(params: { readonly before: GuestRow; readonly newEmail: string; readonly now: Date }): Promise<void> {
    // A consumed challenge row is the pointer the mail recipient resolver reads: it carries the OLD address, never the account's current one.
    const notice = await this.challenges.issue({
      tenantId: params.before.tenantId, guestId: params.before.id, kind: GUEST_CHALLENGE_KIND.EMAIL_CHANGED_NOTICE, secretHash: sha256(randomBytes(16).toString('hex')), target: params.before.email ?? '', now: params.now, expiresAt: params.now,
    });
    await this.challenges.consume({ id: notice.id, now: params.now });
    await this.mail.sendAccountMail({
      tenantId: params.before.tenantId, recipientId: notice.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_EMAIL_CHANGED, dedupeKey: `mail:email-changed:${notice.id}`,
      variables: { guestFirstName: firstNameOf(params.before.name), newEmailMasked: maskEmail(params.newEmail) }, button: { label: 'Ir para o site', url: this.mail.siteUrl('/') },
    });
  }

  private async notifyAccount(params: { readonly row: GuestRow; readonly templateKey: (typeof MAIL_TEMPLATE_KEY)[keyof typeof MAIL_TEMPLATE_KEY]; readonly label: string }): Promise<void> {
    if (!params.row.email) return;
    await this.mail.sendAccountMail({
      tenantId: params.row.tenantId, recipientId: params.row.id, templateKey: params.templateKey, dedupeKey: `mail:${params.templateKey}:${params.row.id}:${Date.now()}`,
      variables: { guestFirstName: firstNameOf(params.row.name) }, button: { label: params.label, url: this.mail.siteUrl('/conta') },
    });
  }

  private async audit(params: { readonly tenantId: string; readonly guestId: string; readonly action: (typeof AUDIT_ACTION)[keyof typeof AUDIT_ACTION]; readonly ip: string | undefined }): Promise<void> {
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.guestId, actorKind: AUDIT_ACTOR.GUEST, action: params.action, targetKind: 'guest', targetId: params.guestId, ip: params.ip });
  }
}
