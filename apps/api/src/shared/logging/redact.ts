// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const REDACTED = '[REDACTED]';
const PHONE_KEYS = new Set(['phone', 'from', 'to', 'waId', 'wa_id', 'guestPhone', 'contactPhone']);
const SECRET_KEYS = new Set([
  'body', 'text', 'message', 'caption', 'password', 'passwordHash', 'authorization', 'cookie', 'set-cookie',
  'x-hub-signature-256', 'x-api-key', 'token', 'refreshToken', 'accessToken', 'email', 'name', 'notes',
  'guestName', 'guestEmail', 'payload', 'collectedData',
]);
const MAX_DEPTH = 6;

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `****${digits.slice(-4)}`;
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return REDACTED;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value === null || typeof value !== 'object') return value;
  const result: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    result[key] = redactEntry({ key, value: inner, depth });
  }
  return result;
}

function redactEntry({ key, value, depth }: { key: string; value: unknown; depth: number }): unknown {
  if (SECRET_KEYS.has(key)) return REDACTED;
  if (PHONE_KEYS.has(key) && typeof value === 'string') return maskPhone(value);
  return redact(value, depth + 1);
}
