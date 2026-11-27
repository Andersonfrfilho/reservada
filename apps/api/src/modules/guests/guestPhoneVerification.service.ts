// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts } from '@/infra/database/schema';
import type { GuestRow } from './guests.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { RateLimitedError } from '@/shared/errors/AppError';
import { maskEmail } from '@/modules/security/securityAudit';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';

import {
  DEFAULT_PHONE_VERIFICATION_METHOD, GUEST_CHALLENGE_KIND, INBOUND_MESSAGE_PREFIX, PHONE_CODE_LENGTH, PHONE_CODE_MAX_ATTEMPTS, PHONE_CODE_RESEND_COOLDOWN_SECONDS, PHONE_CODE_TTL_SECONDS,
  PHONE_VERIFICATION_METHOD, PHONE_VERIFICATION_METHOD_LABEL, type PhoneVerificationMethod,
} from './guestAccount.constant';
import { canonicalGuestPhone } from './guestIdentity';
import type { GuestChallengesService } from './guestChallenges.service';
import { VerificationCodeInvalidError } from './guests.errors';
import type { VerificationSender } from './guestVerificationSenders';

export type PhoneVerificationStart = { readonly method: PhoneVerificationMethod; readonly isFallback: boolean; readonly isSent?: boolean; readonly inbound?: { readonly code: string; readonly message: string; readonly whatsappNumber: string | undefined } };
export type PhoneVerificationOption = { readonly id: PhoneVerificationMethod; readonly label: string; readonly isAvailable: boolean; readonly reason?: string };
export type PendingOffer = { readonly challengeId: string; readonly maskedName: string; readonly maskedEmail: string };
export type InboundOutcome = { readonly outcome: 'ignored' | 'verified' | 'rejected'; readonly guestId?: string };

// "Confirmar meu número: 482 913" in any case and with or without the accent; group 1 is the code.
const INBOUND_PATTERN = /confirmar\s+meu\s+n[uú]mero\s*:?\s*([0-9][0-9\s.-]{2,14})/i;

export function hashPhoneCode(params: { readonly code: string; readonly guestId: string; readonly phone: string; readonly secret: string }): string {
  return createHmac('sha256', params.secret).update(`${params.guestId}:${params.phone}:${params.code}`).digest('hex');
}

function isSameHash(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, 'hex');
  const rightBytes = Buffer.from(right, 'hex');
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

// The method is a company setting (default WhatsApp inbound). Outbound providers (WhatsApp template, SMS) are prepared and off:
// they have no credentials here, so they show as unavailable and a company that picked one falls back to the inbound method.
export class GuestPhoneVerificationService {
  // Outbound ways to deliver the code, registered by the composition root from the environment (off when absent).
  readonly senders: Partial<Record<PhoneVerificationMethod, VerificationSender>> = {};
  // Set by the composition root: "Não fui eu" tells the account's e-mail and the team.
  onDeclined: ((account: GuestRow) => void) | undefined;

  constructor(private readonly database: Database, private readonly challenges: GuestChallengesService, private readonly tenants: TenantsService, private readonly secret: string) {}

  async listMethods(tenantId: string): Promise<{ readonly selected: PhoneVerificationMethod; readonly options: PhoneVerificationOption[] }> {
    const tenant = await this.tenants.findById(tenantId);
    const whatsapp = tenant.siteSettings.socialLinks.whatsapp;
    const options: PhoneVerificationOption[] = [
      whatsapp ? { id: PHONE_VERIFICATION_METHOD.WHATSAPP_INBOUND, label: PHONE_VERIFICATION_METHOD_LABEL['whatsapp-inbound'], isAvailable: true }
        : { id: PHONE_VERIFICATION_METHOD.WHATSAPP_INBOUND, label: PHONE_VERIFICATION_METHOD_LABEL['whatsapp-inbound'], isAvailable: false, reason: 'Informe o WhatsApp da empresa em Redes sociais' },
      this.senders['whatsapp-template'] ? { id: PHONE_VERIFICATION_METHOD.WHATSAPP_TEMPLATE, label: PHONE_VERIFICATION_METHOD_LABEL['whatsapp-template'], isAvailable: true }
        : { id: PHONE_VERIFICATION_METHOD.WHATSAPP_TEMPLATE, label: PHONE_VERIFICATION_METHOD_LABEL['whatsapp-template'], isAvailable: false, reason: 'Modelo de autenticação da Meta ainda não configurado' },
      this.senders.sms ? { id: PHONE_VERIFICATION_METHOD.SMS, label: PHONE_VERIFICATION_METHOD_LABEL.sms, isAvailable: true }
        : { id: PHONE_VERIFICATION_METHOD.SMS, label: PHONE_VERIFICATION_METHOD_LABEL.sms, isAvailable: false, reason: 'Sem credenciais de SMS' },
    ];
    const stored = tenant.siteSettings.phoneVerificationMethod;
    const isKnown = options.some((option) => option.id === stored);
    return { selected: isKnown ? (stored as PhoneVerificationMethod) : DEFAULT_PHONE_VERIFICATION_METHOD, options };
  }

  async resolve(tenantId: string): Promise<{ readonly method: PhoneVerificationMethod; readonly isFallback: boolean; readonly whatsappNumber: string | undefined }> {
    const { selected, options } = await this.listMethods(tenantId);
    const tenant = await this.tenants.findById(tenantId);
    const available = options.filter((option) => option.isAvailable).map((option) => option.id);
    const method = available.includes(selected) ? selected : (available[0] ?? DEFAULT_PHONE_VERIFICATION_METHOD);
    return { method, isFallback: method !== selected, whatsappNumber: tenant.siteSettings.socialLinks.whatsapp || undefined };
  }

  // The code is shown to the signed-in owner only, inside the ready message; the database keeps just its hash.
  async start(params: { readonly tenantId: string; readonly guestId: string; readonly phone: string; readonly now: Date }): Promise<PhoneVerificationStart> {
    const previous = await this.challenges.findLatest({ guestId: params.guestId, kind: GUEST_CHALLENGE_KIND.PHONE_CODE });
    if (previous?.target === params.phone) {
      const waited = (params.now.getTime() - previous.createdAt.getTime()) / 1000;
      if (waited < PHONE_CODE_RESEND_COOLDOWN_SECONDS) throw new RateLimitedError(Math.ceil(PHONE_CODE_RESEND_COOLDOWN_SECONDS - waited));
    }
    const resolved = await this.resolve(params.tenantId);
    const code = Array.from({ length: PHONE_CODE_LENGTH }, () => String(randomInt(0, 10))).join('');
    await this.challenges.issue({
      tenantId: params.tenantId, guestId: params.guestId, kind: GUEST_CHALLENGE_KIND.PHONE_CODE, target: params.phone, now: params.now,
      secretHash: hashPhoneCode({ code, guestId: params.guestId, phone: params.phone, secret: this.secret }), expiresAt: new Date(params.now.getTime() + PHONE_CODE_TTL_SECONDS * 1000),
    });
    const inbound = { code, message: `${INBOUND_MESSAGE_PREFIX} ${code}`, whatsappNumber: resolved.whatsappNumber };
    const sender = resolved.method === PHONE_VERIFICATION_METHOD.WHATSAPP_INBOUND ? undefined : this.senders[resolved.method];
    if (!sender) return { method: resolved.method, isFallback: resolved.isFallback, inbound };
    const isSent = await sender.send({ code, destination: params.phone, expiresInSeconds: PHONE_CODE_TTL_SECONDS }).catch(() => false);
    // A failed delivery still leaves the free way open: the same code can be sent from the guest's own WhatsApp.
    return { method: resolved.method, isFallback: resolved.isFallback, isSent, ...(isSent ? {} : { inbound }) };
  }

  // The WhatsApp host calls this before the bot: the account is found by the SENDER's number, so one only confirms their own number.
  async matchInbound(params: { readonly tenantId: string; readonly text: string; readonly senderPhone: string; readonly now: Date }): Promise<InboundOutcome> {
    const matched = INBOUND_PATTERN.exec(params.text);
    if (!matched?.[1]) return { outcome: 'ignored' };
    const sender = canonicalGuestPhone(`+${params.senderPhone.replace(/\D/g, '')}`);
    if (!sender) return { outcome: 'rejected' };
    const [row] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.phone, sender)));
    if (!row || row.phoneVerifiedAt) return { outcome: 'rejected' };
    const isValid = await this.checkCode({ guestId: row.id, phone: row.phone, code: matched[1].replace(/\D/g, ''), now: params.now });
    if (!isValid) return { outcome: 'rejected' };
    await this.markVerified({ tenantId: params.tenantId, guestId: row.id, now: params.now });
    return { outcome: 'verified', guestId: row.id };
  }

  // The number that wrote to the bot has a live phone code and nobody asked yet: what the bot may say is the masked name and e-mail. Once per code.
  async offerPending(params: { readonly tenantId: string; readonly senderPhone: string; readonly now: Date }): Promise<PendingOffer | undefined> {
    const pending = await this.loadPending(params);
    if (!pending || !(await this.challenges.markAsked({ id: pending.challenge.id, now: params.now }))) return undefined;
    const [first = '', ...rest] = pending.row.name.trim().split(/\s+/);
    const last = rest[rest.length - 1];
    return { challengeId: pending.challenge.id, maskedName: last ? `${first} ${last.slice(0, 1)}.` : first, maskedEmail: pending.row.email ? maskEmail(pending.row.email) : 'sem e-mail' };
  }

  // "Sim, confirmar": the sender's number is the proof; still single use, expiring and attempt-limited.
  async confirmPending(params: { readonly tenantId: string; readonly senderPhone: string; readonly challengeId: string; readonly now: Date }): Promise<boolean> {
    const pending = await this.loadPending(params);
    if (!pending) return false;
    const attempts = await this.challenges.registerAttempt(pending.challenge.id);
    if (attempts === undefined) return false;
    if (attempts > PHONE_CODE_MAX_ATTEMPTS) {
      await this.challenges.consume({ id: pending.challenge.id, now: params.now });
      return false;
    }
    if (!(await this.challenges.consume({ id: pending.challenge.id, now: params.now }))) return false;
    await this.markVerified({ tenantId: params.tenantId, guestId: pending.row.id, now: params.now });
    return true;
  }

  // "Não fui eu": the code is cancelled, the trail records it (no values) and the owner and the team are told.
  async declinePending(params: { readonly tenantId: string; readonly senderPhone: string; readonly challengeId: string; readonly now: Date }): Promise<boolean> {
    const pending = await this.loadPending(params);
    if (!pending || !(await this.challenges.consume({ id: pending.challenge.id, now: params.now }))) return false;
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.GUEST_PHONE_VERIFICATION_DECLINED, targetKind: 'guest', targetId: pending.row.id });
    this.onDeclined?.(pending.row);
    return true;
  }

  private async loadPending(params: { readonly tenantId: string; readonly senderPhone: string; readonly challengeId?: string; readonly now: Date }) {
    const sender = canonicalGuestPhone(`+${params.senderPhone.replace(/\D/g, '')}`);
    if (!sender) return undefined;
    const [row] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.phone, sender)));
    if (!row || row.phoneVerifiedAt) return undefined;
    const challenge = await this.challenges.findLatest({ guestId: row.id, kind: GUEST_CHALLENGE_KIND.PHONE_CODE });
    const isLive = challenge && !challenge.consumedAt && challenge.expiresAt > params.now && challenge.target === row.phone;
    if (!isLive || (params.challengeId !== undefined && challenge.id !== params.challengeId)) return undefined;
    return { row, challenge };
  }

  // The typed code (outbound methods, off today; kept so the swap to the SDK keeps the same use cases).
  async verifyCode(params: { readonly tenantId: string; readonly guestId: string; readonly code: string; readonly now: Date }): Promise<void> {
    const [row] = await this.database.select().from(guestAccounts).where(and(eq(guestAccounts.id, params.guestId), eq(guestAccounts.tenantId, params.tenantId)));
    if (!row) throw new VerificationCodeInvalidError();
    if (row.phoneVerifiedAt) return;
    if (!(await this.checkCode({ guestId: row.id, phone: row.phone, code: params.code.replace(/\D/g, ''), now: params.now }))) throw new VerificationCodeInvalidError();
    await this.markVerified({ tenantId: params.tenantId, guestId: row.id, now: params.now });
  }

  private async checkCode(params: { readonly guestId: string; readonly phone: string; readonly code: string; readonly now: Date }): Promise<boolean> {
    const challenge = await this.challenges.findLatest({ guestId: params.guestId, kind: GUEST_CHALLENGE_KIND.PHONE_CODE });
    const isUsable = challenge && !challenge.consumedAt && challenge.expiresAt > params.now && challenge.target === params.phone;
    if (!isUsable) return false;
    const attempts = await this.challenges.registerAttempt(challenge.id);
    if (attempts === undefined) return false;
    if (attempts > PHONE_CODE_MAX_ATTEMPTS) {
      await this.challenges.consume({ id: challenge.id, now: params.now });
      return false;
    }
    const expected = hashPhoneCode({ code: params.code, guestId: params.guestId, phone: params.phone, secret: this.secret });
    if (!isSameHash(expected, challenge.secretHash)) return false;
    return this.challenges.consume({ id: challenge.id, now: params.now });
  }

  private async markVerified(params: { readonly tenantId: string; readonly guestId: string; readonly now: Date }): Promise<void> {
    await this.database.update(guestAccounts).set({ phoneVerifiedAt: params.now }).where(eq(guestAccounts.id, params.guestId));
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.guestId, actorKind: AUDIT_ACTOR.GUEST, action: AUDIT_ACTION.GUEST_PHONE_VERIFIED, targetKind: 'guest', targetId: params.guestId });
  }
}
