// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { detectImageMime } from '@/modules/catalog/productImages';

const ascii = (text: string): number[] => [...text].map((character) => character.charCodeAt(0));

describe('detectImageMime', () => {
  test('a WebP whose size bytes are not valid UTF-8 is still a WebP', () => {
    // RIFF size 0x0000b4ea: 0xea 0xb4 starts a three-byte UTF-8 sequence that 0x00 breaks.
    const bytes = new Uint8Array([...ascii('RIFF'), 0xea, 0xb4, 0x00, 0x00, ...ascii('WEBPVP8 ')]);
    expect(detectImageMime(bytes)).toBe('image/webp');
  });

  test('something that is not an image is refused', () => {
    expect(detectImageMime(new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE')]))).toBeUndefined();
  });
});
