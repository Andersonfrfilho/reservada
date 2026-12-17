// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { beforeEach, describe, expect, test } from 'bun:test';

import { captureClaimToken, clearClaimToken, isPasswordSetupRequested, PASSWORD_SETUP_QUERY, peekAccountHint, peekClaimToken } from './claimToken';

let currentUrl = '';

function visit(url: string): void {
  currentUrl = url;
  const location = new URL(url);
  (globalThis as { window?: unknown }).window = {
    location: { get href() { return currentUrl; } },
    history: { state: null, replaceState: (_state: unknown, _title: string, next: string) => { currentUrl = `${location.origin}${next}`; } },
  };
}

describe('the account link of the e-mail', () => {
  beforeEach(() => {
    clearClaimToken();
    visit('http://localhost/conta');
    captureClaimToken();
  });

  test('keeps the token, the address and the mode in memory and removes all three from the address bar', () => {
    visit('http://localhost/conta?vincular=abc123&email=maria%40exemplo.test&modo=criar');
    captureClaimToken();
    expect(peekClaimToken()).toBe('abc123');
    expect(peekAccountHint()).toEqual({ email: 'maria@exemplo.test', mode: 'register' });
    expect(currentUrl).toBe('http://localhost/conta');
  });

  test('"entrar" opens login, and an address that is not one is dropped', () => {
    visit('http://localhost/conta?email=nao-e-email&modo=entrar');
    captureClaimToken();
    expect(peekAccountHint()).toEqual({ email: undefined, mode: 'login' });
    expect(peekClaimToken()).toBeUndefined();
  });
});

describe('the create-password button', () => {
  test('asks for the password-setup form and nothing else does', () => {
    expect(isPasswordSetupRequested(`?reserva=ABC123&${PASSWORD_SETUP_QUERY}`)).toBe(true);
    expect(isPasswordSetupRequested('?reserva=ABC123')).toBe(false);
    expect(isPasswordSetupRequested('?modo=entrar')).toBe(false);
  });
});
