// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The Turnstile token of the booking form lives here, in memory only: the widget writes it, the submit reads it, and a sent token is spent
// (single use at Cloudflare), so the submit asks the widget for a fresh one.
let currentToken: string | undefined;
let resetWidget: (() => void) | undefined;

export function setCaptchaToken(token: string | undefined): void {
  currentToken = token;
}

export function readCaptchaToken(): string | undefined {
  return currentToken;
}

export function registerCaptchaReset(reset: (() => void) | undefined): void {
  resetWidget = reset;
}

// After every submit, sent or refused: the token cannot be used twice.
export function spendCaptchaToken(): void {
  currentToken = undefined;
  resetWidget?.();
}
