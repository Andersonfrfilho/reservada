// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Booking portals take the picture exactly as hosted, and not all of them read WebP: `?format=jpeg` serves the same picture as JPEG.
import sharp from 'sharp';

export const JPEG_FORMAT_PARAM = 'format';
export const JPEG_FORMAT_VALUE = 'jpeg';
export const JPEG_MIME = 'image/jpeg';
const JPEG_QUALITY = 88;
const WHITE_BACKGROUND = '#ffffff';
const CONVERTIBLE_MIMES: ReadonlySet<string> = new Set(['image/webp', 'image/png']);

export function wantsJpeg(requestUrl: string): boolean {
  return new URL(requestUrl).searchParams.get(JPEG_FORMAT_PARAM) === JPEG_FORMAT_VALUE;
}

export type PictureBytes = { readonly bytes: Uint8Array; readonly mime: string };

// Only WebP and PNG are converted (transparency goes onto white); anything else is returned untouched.
export async function toJpegWhenAsked(params: { readonly requestUrl: string; readonly picture: PictureBytes }): Promise<PictureBytes> {
  const { picture } = params;
  if (!wantsJpeg(params.requestUrl) || !CONVERTIBLE_MIMES.has(picture.mime)) return picture;
  const converted = await sharp(picture.bytes).flatten({ background: WHITE_BACKGROUND }).jpeg({ quality: JPEG_QUALITY }).toBuffer();
  return { bytes: new Uint8Array(converted), mime: JPEG_MIME };
}
