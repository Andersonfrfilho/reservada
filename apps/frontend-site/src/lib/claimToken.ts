// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const CLAIM_QUERY_PARAMETER = 'vincular';
const EMAIL_QUERY_PARAMETER = 'email';
const MODE_QUERY_PARAMETER = 'modo';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAXIMUM_EMAIL_LENGTH = 200;

// The "create password" button of the payment screen: a guest who just booked has an account without a password, so the account page opens the password-setup form instead of login.
export const PASSWORD_SETUP_QUERY = 'modo=senha';

export function isPasswordSetupRequested(search: string): boolean {
  return new URLSearchParams(search).get(MODE_QUERY_PARAMETER) === 'senha';
}

export type AccountMode = 'login' | 'register';
export type AccountHint = { readonly email: string | undefined; readonly mode: AccountMode | undefined };

// Kept in memory only: never in storage, never in the URL once read (pixel, analytics and Referer see the URL).
let pendingToken: string | undefined;
let pendingHint: AccountHint = { email: undefined, mode: undefined };

function readHint(params: URLSearchParams): AccountHint {
  const email = params.get(EMAIL_QUERY_PARAMETER)?.trim();
  const mode = params.get(MODE_QUERY_PARAMETER);
  return {
    email: email && email.length <= MAXIMUM_EMAIL_LENGTH && EMAIL_PATTERN.test(email) ? email : undefined,
    mode: mode === 'criar' ? 'register' : mode === 'entrar' ? 'login' : undefined,
  };
}

// The link of the reservation e-mail carries the claim token, the address the e-mail went to and whether that address already has an account.
export function captureClaimToken(): void {
  const url = new URL(window.location.href);
  const token = url.searchParams.get(CLAIM_QUERY_PARAMETER);
  const hasHint = url.searchParams.has(EMAIL_QUERY_PARAMETER) || url.searchParams.has(MODE_QUERY_PARAMETER);
  if (token === null && !hasHint) return;
  if (token !== null) pendingToken = token.trim() || undefined;
  if (hasHint) pendingHint = readHint(url.searchParams);
  for (const name of [CLAIM_QUERY_PARAMETER, EMAIL_QUERY_PARAMETER, MODE_QUERY_PARAMETER]) url.searchParams.delete(name);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function peekClaimToken(): string | undefined {
  return pendingToken;
}

export function peekAccountHint(): AccountHint {
  return pendingHint;
}

export function clearClaimToken(): void {
  pendingToken = undefined;
}
