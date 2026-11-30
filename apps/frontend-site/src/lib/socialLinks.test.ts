// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { resolveSocialUrl, SOCIAL_ORDER } from './socialLinks';

describe('footer profile links', () => {
  test('the five profile links come first, in the company order, with WhatsApp last', () => {
    expect(SOCIAL_ORDER.slice(0, 4)).toEqual(['instagram', 'facebook', 'youtube', 'google']);
    expect(SOCIAL_ORDER.at(-1)).toBe('whatsapp');
  });

  test('WhatsApp becomes wa.me of the company number; other networks need a full link', () => {
    expect(resolveSocialUrl('whatsapp', '5500999990000')).toBe('https://wa.me/5500999990000');
    expect(resolveSocialUrl('google', 'https://maps.app.goo.gl/abc')).toBe('https://maps.app.goo.gl/abc');
    expect(resolveSocialUrl('google', 'abc')).toBeUndefined();
    expect(resolveSocialUrl('instagram', '')).toBeUndefined();
  });
});
