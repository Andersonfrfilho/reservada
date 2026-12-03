// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { formatHoldDeadline } from './holdDeadline';

const SAO_PAULO = 'America/Sao_Paulo';

describe('formatHoldDeadline', () => {
  test('a hold without deadline has nothing to show', () => {
    expect(formatHoldDeadline({ expiresAt: null, timeZone: SAO_PAULO })).toBeUndefined();
    expect(formatHoldDeadline({ expiresAt: undefined, timeZone: SAO_PAULO })).toBeUndefined();
  });
  test('day, month and the hour in 24 h, in the company time zone (UTC-3)', () => {
    const text = formatHoldDeadline({ expiresAt: '2026-12-04T17:31:00.000Z', timeZone: SAO_PAULO }) ?? '';
    expect(text).toContain('14:31');
    expect(text).not.toMatch(/AM|PM/i);
  });
  test('the afternoon is 24 h too', () => {
    expect(formatHoldDeadline({ expiresAt: '2026-12-04T22:05:00.000Z', timeZone: SAO_PAULO })).toContain('19:05');
  });
  test('the clock is the company time zone, not a fixed one', () => {
    expect(formatHoldDeadline({ expiresAt: '2026-12-04T17:31:00.000Z', timeZone: 'America/Manaus' })).toContain('13:31');
  });
});
