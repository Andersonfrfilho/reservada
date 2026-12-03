// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { isPublicChannel } from '@/shared/booking/publicChannel';

describe('isPublicChannel', () => {
  test('only the site is public; the bot, the panel and the other channels are not', () => {
    expect(isPublicChannel('site')).toBe(true);
    expect(isPublicChannel('whatsapp')).toBe(false);
    expect(isPublicChannel('bot')).toBe(false);
    expect(isPublicChannel('panel')).toBe(false);
    expect(isPublicChannel('ota')).toBe(false);
  });

  test('is case sensitive, as the channel values are stored', () => {
    expect(isPublicChannel('SITE')).toBe(false);
    expect(isPublicChannel('')).toBe(false);
  });
});
