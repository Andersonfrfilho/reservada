// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import sharp from 'sharp';

import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import { MAXIMUM_STICKER_BYTES, STICKER_MARGIN, STICKER_SIDE, WIDE_LOGO_RATIO } from './welcomeSticker.constant';

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 } as const;
// Vector sources are rasterised at this density, so a small SVG is not blurred when scaled up to 512 px.
const VECTOR_DENSITY = 300;
const QUALITY_STEPS = [90, 80, 70, 60, 50, 40, 30] as const;

export class StickerGenerationError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.STICKER_GENERATION_FAILED, message: 'Não foi possível gerar a figurinha com a imagem da marca', status: 422 });
  }
}

export type StickerSourceChoice = 'logo' | 'mark';

// The symbol replaces a wide logo; without a symbol the logo is used as it is, centred with margin.
export function pickStickerSource(params: { readonly hasLogo: boolean; readonly hasMark: boolean; readonly logoAspectRatio: number | undefined }): StickerSourceChoice | undefined {
  if (params.hasLogo && params.hasMark && (params.logoAspectRatio ?? 1) > WIDE_LOGO_RATIO) return 'mark';
  if (params.hasLogo) return 'logo';
  if (params.hasMark) return 'mark';
  return undefined;
}

export async function readAspectRatio(bytes: Uint8Array): Promise<number | undefined> {
  const { width, height } = await sharp(bytes, { density: VECTOR_DENSITY }).metadata();
  return width && height ? width / height : undefined;
}

// Draws the brand image on a transparent 512 × 512 canvas, fitted inside the margin and never cropped or stretched.
export async function renderStickerWebp(bytes: Uint8Array): Promise<Buffer> {
  try {
    const artSide = STICKER_SIDE - STICKER_MARGIN * 2;
    const canvas = await sharp(bytes, { density: VECTOR_DENSITY })
      .resize(artSide, artSide, { fit: 'contain', background: TRANSPARENT })
      .extend({ top: STICKER_MARGIN, bottom: STICKER_MARGIN, left: STICKER_MARGIN, right: STICKER_MARGIN, background: TRANSPARENT })
      .png().toBuffer();
    for (const quality of QUALITY_STEPS) {
      const webp = await sharp(canvas).webp({ quality, alphaQuality: 100, effort: 4 }).toBuffer();
      if (webp.byteLength <= MAXIMUM_STICKER_BYTES) return webp;
    }
  } catch {
    throw new StickerGenerationError();
  }
  throw new StickerGenerationError();
}
