// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { isTrackingAllowed } from './trackingConsent';

describe('isTrackingAllowed', () => {
  test('only an explicit acceptance lets a tag load', () => {
    expect(isTrackingAllowed('accepted')).toBe(true);
    expect(isTrackingAllowed('declined')).toBe(false);
    expect(isTrackingAllowed('unset')).toBe(false);
  });
});
