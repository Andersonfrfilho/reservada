// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';
import sharp from 'sharp';

import { cleanCutoutPixels, cleanFigureCutout } from '@/modules/media/figureCutout';

const SIZE = 20;
const PALE = [223, 233, 225];
const SHIRT = [193, 182, 178];
const SKIN = [143, 85, 48];
const WHITE = [250, 250, 250];
const SLEEVE = [241, 229, 224];

type Rgb = readonly number[];

// 20x20, transparent frame; inside: a skin block with a white "eye", a shirt strip and pale-background leftovers.
function figure(): Uint8Array {
  const data = new Uint8Array(SIZE * SIZE * 4);
  const paint = (column: number, row: number, rgb: Rgb): void => {
    const offset = (row * SIZE + column) * 4;
    data.set([rgb[0] ?? 0, rgb[1] ?? 0, rgb[2] ?? 0, 255], offset);
  };
  for (let row = 4; row < 16; row++) for (let column = 4; column < 14; column++) paint(column, row, SKIN);
  paint(8, 8, WHITE);
  for (let column = 4; column < 14; column++) paint(column, 14, SHIRT);
  for (let row = 4; row < 16; row++) { paint(14, row, PALE); paint(15, row, PALE); }
  paint(2, 2, PALE);
  // a pale warm sleeve that touches the outline through a notch must stay
  for (let column = 4; column < 14; column++) paint(column, 16, SLEEVE);
  return data;
}

const alphaAt = (data: Uint8Array, column: number, row: number): number => data[(row * SIZE + column) * 4 + 3] ?? 0;

describe('cleanCutoutPixels', () => {
  const result = cleanCutoutPixels({ data: figure(), width: SIZE, height: SIZE });

  test('clears the pale background glued to the outline and the detached speck', () => {
    expect(alphaAt(result.data, 14, 8)).toBe(0);
    expect(alphaAt(result.data, 15, 8)).toBe(0);
    expect(alphaAt(result.data, 2, 2)).toBe(0);
  });

  test('keeps skin, a white eye inside the figure and a warm pale shirt', () => {
    expect(alphaAt(result.data, 6, 6)).toBe(255);
    expect(alphaAt(result.data, 8, 8)).toBe(255);
    expect(alphaAt(result.data, 6, 14)).toBe(255);
  });

  test('keeps a pale warm sleeve even when it touches the outline', () => {
    expect(alphaAt(result.data, 6, 16)).toBe(255);
    expect(alphaAt(result.data, 13, 16)).toBe(255);
  });

  test('is idempotent: a clean figure changes nothing', () => {
    const again = cleanCutoutPixels({ data: result.data, width: SIZE, height: SIZE });
    expect(again.changedPixels).toBe(0);
  });
});

describe('cleanFigureCutout', () => {
  test('returns the same bytes for something that is not a decodable image', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    expect(await cleanFigureCutout(bytes)).toBe(bytes);
  });

  test('returns the same bytes for an opaque image (nothing to cut around)', async () => {
    const opaque = new Uint8Array(await sharp({ create: { width: 4, height: 4, channels: 3, background: '#e0e8e0' } }).png().toBuffer());
    expect(await cleanFigureCutout(opaque)).toBe(opaque);
  });

  test('cleans a PNG and keeps the cleaned PNG decodable', async () => {
    const png = new Uint8Array(await sharp(Buffer.from(figure()), { raw: { width: SIZE, height: SIZE, channels: 4 } }).png().toBuffer());
    const cleaned = await cleanFigureCutout(png);
    expect(cleaned).not.toBe(png);
    const { data } = await sharp(cleaned).raw().toBuffer({ resolveWithObject: true });
    expect(alphaAt(new Uint8Array(data), 14, 8)).toBe(0);
    expect(alphaAt(new Uint8Array(data), 6, 6)).toBe(255);
  });
});
