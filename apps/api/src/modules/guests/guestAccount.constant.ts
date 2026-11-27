// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const GUEST_CHALLENGE_KIND = { EMAIL_CHANGE: 'email_change', PHONE_CODE: 'phone_code', EMAIL_CHANGED_NOTICE: 'email_changed_notice' } as const;
export type GuestChallengeKind = (typeof GUEST_CHALLENGE_KIND)[keyof typeof GUEST_CHALLENGE_KIND];

// Same ids as PHONE_VERIFICATION_METHOD of @adatechnology/user-contracts: moving to the SDK is an import change.
export const PHONE_VERIFICATION_METHOD = { WHATSAPP_INBOUND: 'whatsapp-inbound', WHATSAPP_TEMPLATE: 'whatsapp-template', SMS: 'sms' } as const;
export type PhoneVerificationMethod = (typeof PHONE_VERIFICATION_METHOD)[keyof typeof PHONE_VERIFICATION_METHOD];
export const DEFAULT_PHONE_VERIFICATION_METHOD: PhoneVerificationMethod = PHONE_VERIFICATION_METHOD.WHATSAPP_INBOUND;
export const PHONE_VERIFICATION_METHOD_LABEL: Readonly<Record<PhoneVerificationMethod, string>> = {
  'whatsapp-inbound': 'WhatsApp (o cliente envia o código) — gratuito',
  'whatsapp-template': 'WhatsApp (enviamos o código) — cobrado pela Meta',
  sms: 'SMS — cobrado por mensagem',
};

export const EMAIL_CHANGE_TTL_SECONDS = 24 * 60 * 60;
export const PHONE_CODE_TTL_SECONDS = 10 * 60;
export const PHONE_CODE_LENGTH = 6;
export const PHONE_CODE_MAX_ATTEMPTS = 5;
export const PHONE_CODE_RESEND_COOLDOWN_SECONDS = 60;
export const INBOUND_MESSAGE_PREFIX = 'Confirmar meu número:';
export const INBOUND_CONFIRMED_REPLY = 'Pronto, seu número foi confirmado ✅';
export const INBOUND_REJECTED_REPLY = 'Não consegui confirmar este código. Peça um novo na sua conta do site.';
