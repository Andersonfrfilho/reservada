// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, guestSessions } from '@/infra/database/schema';
import { AUTH_TOKEN_KIND, EMAIL_CONFIRMATION_TTL_SECONDS, MAIL_TEMPLATE_KEY, PASSWORD_RESET_TTL_SECONDS } from '@/modules/mail/mail.constant';
import type { AuthTokensService } from '@/modules/mail/authTokens.service';
import type { MailService } from '@/modules/mail/mail.service';
import { LOCKOUT_SCOPE, type LockoutSubject } from '@/modules/security/loginLockout.service';
import { SECURITY_AUDIT_ACTION, maskEmail, recordSecurityEvent } from '@/modules/security/securityAudit';
import { RateLimitedError, ValidationError } from '@/shared/errors/AppError';
import { describeDuration } from '@/modules/mail/mailText';
import { maskPhone } from '@/shared/logging/redact';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import { GuestCredentialsError, GuestEmailAlreadyUsedError, GuestIdentityConflictError, GuestPasswordSetupRequiredError, InvalidOrExpiredLinkError, WeakPasswordError } from './guests.errors';
import { PASSWORD_PROBLEM_MESSAGE, findPasswordProblem, hashGuestPassword, verifyGuestPassword } from './guestPassword';
import { canonicalGuestPhone } from './guestIdentity';
import { toGuestMe, type GuestMe, type GuestRow, type GuestsService } from './guests.service';

const CONFIRM_EMAIL_PATH = '/conta/confirmar-email';
const RESET_PASSWORD_PATH = '/conta/redefinir-senha';
const TOKEN_QUERY = 'token';

export type PasswordLoginParams = { readonly tenantId: string; readonly identifier: string; readonly password: string; readonly ip?: string | undefined; readonly locale?: SiteLocale | undefined };
export type RegisterGuestParams = { readonly tenantId: string; readonly name: string; readonly phone: string; readonly cpf: string; readonly email: string; readonly password: string; readonly ip?: string | undefined; readonly locale?: SiteLocale | undefined };
export type PasswordSetupParams = { readonly tenantId: string; readonly phone: string; readonly cpf: string; readonly password: string; readonly email?: string | undefined; readonly ip?: string | undefined; readonly locale?: SiteLocale | undefined };
export type GuestSessionResult = { readonly guest: GuestMe; readonly sessionToken: string };

// E-mail or phone + password; CPF identifies reservations and unlocks the one-time password setup of older accounts.
export class GuestPasswordAuthService {
  private readonly missingAccountHash: Promise<string>;

  constructor(
    private readonly database: Database, private readonly guests: GuestsService, private readonly tokens: AuthTokensService, private readonly mail: MailService,
  ) {
    this.missingAccountHash = hashGuestPassword(crypto.randomUUID());
  }

  async login(params: PasswordLoginParams): Promise<GuestSessionResult> {
    const { subject, row } = await this.findForLogin(params);
    await this.guests.lockout.assertNotLocked(subject);
    if (row && !row.passwordHash && subject.identifier === row.phone) throw new GuestPasswordSetupRequiredError();
    const isValid = await verifyGuestPassword({ password: params.password, hash: row?.passwordHash ?? await this.missingAccountHash });
    if (!row || !row.passwordHash || !isValid) return this.fail({ subject, row, ip: params.ip });
    await this.guests.lockout.clear(subject);
    const followed = await this.guests.followSiteLanguage({ row, locale: params.locale });
    return { guest: toGuestMe(followed), sessionToken: await this.guests.openSession(row.id) };
  }

  async register(params: RegisterGuestParams): Promise<GuestSessionResult> {
    const email = params.email.trim().toLowerCase();
    const phone = canonicalGuestPhone(params.phone);
    this.assertPassword({ password: params.password, phone, email });
    const [emailOwner] = await this.database.select({ id: guestAccounts.id }).from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.email, email)));
    const { guest } = await this.guests.linkAccount({ tenantId: params.tenantId, name: params.name, phone: params.phone, cpf: params.cpf, ip: params.ip, locale: params.locale });
    if (guest.hasPassword) throw new GuestIdentityConflictError();
    if (emailOwner && emailOwner.id !== guest.id) throw new GuestEmailAlreadyUsedError();
    return this.setPasswordAndOpen({ tenantId: params.tenantId, guestId: guest.id, password: params.password, email, name: params.name });
  }

  // Older account (phone + CPF, no password): the CPF is asked once, under the same lockout, and the password is created.
  async setupPassword(params: PasswordSetupParams): Promise<GuestSessionResult> {
    const identity = this.guests.resolveIdentity({ tenantId: params.tenantId, phone: params.phone, cpf: params.cpf });
    await this.guests.lockout.assertNotLocked(identity.subject);
    const row = identity.phone ? await this.guests.findByPhone(params.tenantId, identity.phone) : undefined;
    if (!row || row.passwordHash || !this.guests.matches(row, identity)) return this.fail({ subject: identity.subject, row, ip: params.ip });
    await this.guests.lockout.clear(identity.subject);
    await this.guests.followSiteLanguage({ row, locale: params.locale });
    const email = (params.email ?? row.email ?? '').trim().toLowerCase();
    if (!email) throw new ValidationError('Informe um e-mail para recuperar a senha quando precisar', { field: 'email' });
    this.assertPassword({ password: params.password, phone: row.phone, email });
    await this.assertEmailFree({ tenantId: params.tenantId, email, guestId: row.id });
    return this.setPasswordAndOpen({ tenantId: params.tenantId, guestId: row.id, password: params.password, email, name: row.name });
  }

  async requestEmailConfirmation(params: { readonly tenantId: string; readonly guestId: string }): Promise<void> {
    const [row] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.id, params.guestId), eq(guestAccounts.tenantId, params.tenantId)));
    if (!row?.email || row.emailVerifiedAt) return;
    const token = await this.tokens.issue({ tenantId: params.tenantId, kind: AUTH_TOKEN_KIND.GUEST_EMAIL_CONFIRMATION, subjectId: row.id, ttlSeconds: EMAIL_CONFIRMATION_TTL_SECONDS });
    await this.mail.sendAccountMail({
      tenantId: params.tenantId, recipientId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_EMAIL_CONFIRMATION, dedupeKey: `mail:email-confirmation:${row.id}:${token.slice(0, 12)}`,
      variables: { guestFirstName: firstNameOf(row.name), expiresText: describeDuration({ seconds: EMAIL_CONFIRMATION_TTL_SECONDS, locale: row.locale }) },
      button: { label: 'Confirmar meu e-mail', url: this.linkTo({ path: CONFIRM_EMAIL_PATH, token }) },
    });
  }

  async confirmEmail(params: { readonly tenantId: string; readonly token: string }): Promise<void> {
    const consumed = await this.tokens.consume({ tenantId: params.tenantId, kind: AUTH_TOKEN_KIND.GUEST_EMAIL_CONFIRMATION, token: params.token });
    if (!consumed) throw new InvalidOrExpiredLinkError();
    await this.database.update(guestAccounts).set({ emailVerifiedAt: new Date() }).where(and(eq(guestAccounts.id, consumed.subjectId), eq(guestAccounts.tenantId, params.tenantId)));
  }

  // Always the same answer: the reply and the work never reveal whether the e-mail has an account.
  async requestPasswordReset(params: { readonly tenantId: string; readonly email: string; readonly locale?: SiteLocale | undefined }): Promise<void> {
    const email = params.email.trim().toLowerCase();
    const [found] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.email, email)));
    if (!found) return;
    const row = await this.guests.followSiteLanguage({ row: found, locale: params.locale });
    const token = await this.tokens.issue({ tenantId: params.tenantId, kind: AUTH_TOKEN_KIND.GUEST_PASSWORD_RESET, subjectId: row.id, ttlSeconds: PASSWORD_RESET_TTL_SECONDS });
    await this.mail.sendAccountMail({
      tenantId: params.tenantId, recipientId: row.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_PASSWORD_RESET, dedupeKey: `mail:guest-reset:${row.id}:${token.slice(0, 12)}`,
      variables: { guestFirstName: firstNameOf(row.name), expiresText: describeDuration({ seconds: PASSWORD_RESET_TTL_SECONDS, locale: row.locale }) },
      button: { label: 'Criar uma nova senha', url: this.linkTo({ path: RESET_PASSWORD_PATH, token }) },
    });
  }

  // The link proves the e-mail is the guest's: it also confirms it, ends every open session and lifts the lockouts.
  async confirmPasswordReset(params: { readonly tenantId: string; readonly token: string; readonly password: string }): Promise<void> {
    this.assertPassword({ password: params.password, phone: undefined, email: undefined });
    const consumed = await this.tokens.consume({ tenantId: params.tenantId, kind: AUTH_TOKEN_KIND.GUEST_PASSWORD_RESET, token: params.token });
    if (!consumed) throw new InvalidOrExpiredLinkError();
    const [row] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.id, consumed.subjectId), eq(guestAccounts.tenantId, params.tenantId)));
    if (!row) throw new InvalidOrExpiredLinkError();
    this.assertPassword({ password: params.password, phone: row.phone, email: row.email ?? undefined });
    const passwordHash = await hashGuestPassword(params.password);
    await this.database.transaction(async (transaction) => {
      await transaction.update(guestAccounts).set({ passwordHash, emailVerifiedAt: row.emailVerifiedAt ?? new Date() }).where(eq(guestAccounts.id, row.id));
      await transaction.delete(guestSessions).where(eq(guestSessions.guestId, row.id));
    });
    await this.guests.lockout.clear(this.subjectOf({ tenantId: params.tenantId, identifier: row.phone }));
    if (row.email) await this.guests.lockout.clear(this.subjectOf({ tenantId: params.tenantId, identifier: emailIdentifier(row.email) }));
  }

  private async setPasswordAndOpen(params: { readonly tenantId: string; readonly guestId: string; readonly password: string; readonly email: string; readonly name: string }): Promise<GuestSessionResult> {
    const passwordHash = await hashGuestPassword(params.password);
    const [before] = await this.database.select({ email: guestAccounts.email }).from(guestAccounts).where(eq(guestAccounts.id, params.guestId));
    const [row] = await this.database.update(guestAccounts).set({
      passwordHash, email: params.email, name: params.name.trim(), ...(before?.email === params.email ? {} : { emailVerifiedAt: null }),
    }).where(eq(guestAccounts.id, params.guestId)).returning();
    if (!row) throw new GuestCredentialsError();
    if (!row.emailVerifiedAt) await this.requestEmailConfirmation({ tenantId: params.tenantId, guestId: row.id });
    return { guest: toGuestMe(row), sessionToken: await this.guests.openSession(row.id) };
  }

  private async findForLogin(params: PasswordLoginParams): Promise<{ readonly subject: LockoutSubject; readonly row: GuestRow | undefined }> {
    const identifier = params.identifier.trim();
    if (identifier.includes('@')) {
      const email = identifier.toLowerCase();
      const [row] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.email, email)));
      return { subject: this.subjectOf({ tenantId: params.tenantId, identifier: emailIdentifier(email) }), row };
    }
    const phone = canonicalGuestPhone(identifier);
    const row = phone ? await this.guests.findByPhone(params.tenantId, phone) : undefined;
    return { subject: this.subjectOf({ tenantId: params.tenantId, identifier: phone ?? identifier.replace(/\D/g, '') }), row };
  }

  private async fail(params: { readonly subject: LockoutSubject; readonly row: GuestRow | undefined; readonly ip: string | undefined }): Promise<never> {
    const { subject, row, ip } = params;
    const outcome = await this.guests.lockout.registerFailure(subject);
    const masked = subject.identifier.startsWith('email:') ? maskEmail(subject.identifier.slice('email:'.length)) : maskPhone(subject.identifier);
    await recordSecurityEvent({
      executor: this.database, tenantId: subject.tenantId, actorKind: 'guest', ip, targetKind: row ? 'guest' : 'guest_identifier', targetId: row ? row.id : masked,
      action: outcome.hasJustLocked ? SECURITY_AUDIT_ACTION.GUEST_LOCKED : SECURITY_AUDIT_ACTION.GUEST_LOGIN_FAILED,
      metadata: outcome.hasJustLocked ? { lockLevel: outcome.lockLevel, lockedUntil: outcome.lockedUntil?.toISOString(), masked } : {},
    });
    if (outcome.hasJustLocked && outcome.lockedUntil) throw new RateLimitedError(Math.ceil((outcome.lockedUntil.getTime() - Date.now()) / 1000));
    throw new GuestCredentialsError();
  }

  private async assertEmailFree(params: { readonly tenantId: string; readonly email: string; readonly guestId: string }): Promise<void> {
    const [owner] = await this.database.select({ id: guestAccounts.id }).from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.email, params.email)));
    if (owner && owner.id !== params.guestId) throw new GuestEmailAlreadyUsedError();
  }

  private assertPassword(params: { readonly password: string; readonly phone: string | undefined; readonly email: string | undefined }): void {
    const problem = findPasswordProblem(params);
    if (problem) throw new WeakPasswordError(PASSWORD_PROBLEM_MESSAGE[problem]);
  }

  private subjectOf(params: { readonly tenantId: string; readonly identifier: string }): LockoutSubject {
    return { tenantId: params.tenantId, scope: LOCKOUT_SCOPE.GUEST, identifier: params.identifier };
  }

  private linkTo(params: { readonly path: string; readonly token: string }): string {
    return `${this.mail.siteUrl(params.path)}?${TOKEN_QUERY}=${params.token}`;
  }
}

function emailIdentifier(email: string): string {
  return `email:${email}`;
}

function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
