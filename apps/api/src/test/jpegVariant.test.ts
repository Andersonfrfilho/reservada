// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, it } from 'bun:test';

import sharp from 'sharp';

import { toJpegWhenAsked } from '@/modules/media/jpegVariant';

const isJpeg = (bytes: Uint8Array): boolean => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const BASE = 'https://example.test/v1/public/product-images/abc';

async function sample(format: 'webp' | 'png'): Promise<{ bytes: Uint8Array; mime: string }> {
  const image = sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 0.5 } } });
  const buffer = format === 'webp' ? await image.webp().toBuffer() : await image.png().toBuffer();
  return { bytes: new Uint8Array(buffer), mime: `image/${format}` };
}

describe('jpeg variant of a hosted picture', () => {
  it('converts WebP to a real JPEG when asked', async () => {
    const result = await toJpegWhenAsked({ requestUrl: `${BASE}?format=jpeg`, picture: await sample('webp') });
    expect(result.mime).toBe('image/jpeg');
    expect(isJpeg(result.bytes)).toBe(true);
  });

  it('converts PNG with transparency (flattened on white)', async () => {
    const result = await toJpegWhenAsked({ requestUrl: `${BASE}?format=jpeg`, picture: await sample('png') });
    expect(isJpeg(result.bytes)).toBe(true);
  });

  it('leaves the picture alone without the parameter or with another value', async () => {
    const picture = await sample('webp');
    expect(await toJpegWhenAsked({ requestUrl: BASE, picture })).toBe(picture);
    expect(await toJpegWhenAsked({ requestUrl: `${BASE}?format=png`, picture })).toBe(picture);
  });

  it('does not touch a JPEG that is already a JPEG', async () => {
    const jpeg = { bytes: new Uint8Array(await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).jpeg().toBuffer()), mime: 'image/jpeg' };
    expect(await toJpegWhenAsked({ requestUrl: `${BASE}?format=jpeg`, picture: jpeg })).toBe(jpeg);
  });
});
