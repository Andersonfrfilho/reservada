// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { formatHoldDeadline } from './holdDeadline';

describe('formatHoldDeadline', () => {
  test('a hold without deadline has nothing to show', () => {
    expect(formatHoldDeadline(null)).toBeUndefined();
    expect(formatHoldDeadline(undefined)).toBeUndefined();
  });
  test('day, month and the hour in 24 h, in the company time zone (UTC-3)', () => {
    const text = formatHoldDeadline('2026-12-04T17:31:00.000Z') ?? '';
    expect(text).toContain('14:31');
    expect(text).not.toMatch(/AM|PM/i);
  });
  test('the afternoon is 24 h too', () => {
    expect(formatHoldDeadline('2026-12-04T22:05:00.000Z')).toContain('19:05');
  });
});
