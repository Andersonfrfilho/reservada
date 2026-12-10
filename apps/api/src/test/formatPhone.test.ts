// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { EMPTY_PHONE_LABEL, formatPhone } from '@/shared/text/formatters';

describe('formatPhone', () => {
  test('formats a Brazilian mobile', () => {
    expect(formatPhone('5511987654321')).toBe('(11) 98765-4321');
  });

  test('keeps the plus prefix on foreign numbers', () => {
    expect(formatPhone('14155550123')).toBe('+14155550123');
  });

  test('shows a placeholder for an empty phone (portal booking without contact)', () => {
    expect(formatPhone('')).toBe(EMPTY_PHONE_LABEL);
  });
});
