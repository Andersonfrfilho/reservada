// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { hasGuestSessionHint } from './guestSessionHint';

describe('hasGuestSessionHint', () => {
  test('is false for an anonymous visitor', () => {
    expect(hasGuestSessionHint('')).toBe(false);
    expect(hasGuestSessionHint('theme=dark; other=1')).toBe(false);
  });

  test('is true once the hint cookie is set, among other cookies', () => {
    expect(hasGuestSessionHint('guest_session_hint=1')).toBe(true);
    expect(hasGuestSessionHint('a=1; guest_session_hint=1; b=2')).toBe(true);
  });

  test('is false after the cookie was cleared', () => {
    expect(hasGuestSessionHint('guest_session_hint=')).toBe(false);
  });
});
