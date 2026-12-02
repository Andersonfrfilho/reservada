// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import sharp from 'sharp';

import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import {
  AVATAR_STICKER_MARGIN, MAXIMUM_STICKER_BYTES, STICKER_MARGIN, STICKER_OUTLINE_WIDTH, STICKER_SIDE, STICKER_STYLE, WIDE_LOGO_RATIO, type StickerStyle,
} from './welcomeSticker.constant';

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

async function drawArt(params: { readonly bytes: Uint8Array; readonly margin: number }): Promise<Buffer> {
  const artSide = STICKER_SIDE - params.margin * 2;
  return sharp(params.bytes, { density: VECTOR_DENSITY })
    .resize(artSide, artSide, { fit: 'contain', background: TRANSPARENT })
    .extend({ top: params.margin, bottom: params.margin, left: params.margin, right: params.margin, background: TRANSPARENT })
    .ensureAlpha().png().toBuffer();
}

// White die-cut border: the art's silhouette grown by the outline width and rounded, drawn behind the art.
// sharp's `erode` is the one that grows the opaque area of an alpha mask (`dilate` shrinks it).
async function addWhiteOutline(art: Buffer): Promise<Buffer> {
  const silhouette = await sharp(art).extractChannel('alpha').threshold(8).erode(STICKER_OUTLINE_WIDTH).blur(6).threshold(128).blur(0.8).png().toBuffer();
  const white = await sharp({ create: { width: STICKER_SIDE, height: STICKER_SIDE, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .joinChannel(silhouette).png().toBuffer();
  return sharp(white).composite([{ input: art }]).png().toBuffer();
}

// The picture fills a circle (cover crop, its own background kept); outside the circle the sticker is transparent.
async function drawRoundAvatar(bytes: Uint8Array): Promise<Buffer> {
  const diameter = STICKER_SIDE - AVATAR_STICKER_MARGIN * 2;
  const picture = await sharp(bytes, { density: VECTOR_DENSITY }).resize(diameter, diameter, { fit: 'cover', position: 'attention' }).ensureAlpha().png().toBuffer();
  const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${diameter}" height="${diameter}"><circle cx="${diameter / 2}" cy="${diameter / 2}" r="${diameter / 2}" fill="#fff"/></svg>`);
  const round = await sharp(picture).composite([{ input: circle, blend: 'dest-in' }]).png().toBuffer();
  return sharp(round).extend({ top: AVATAR_STICKER_MARGIN, bottom: AVATAR_STICKER_MARGIN, left: AVATAR_STICKER_MARGIN, right: AVATAR_STICKER_MARGIN, background: TRANSPARENT }).png().toBuffer();
}

async function drawCanvas(params: { readonly bytes: Uint8Array; readonly style: StickerStyle }): Promise<Buffer> {
  if (params.style === STICKER_STYLE.AVATAR) return drawRoundAvatar(params.bytes);
  const hasOutline = params.style === STICKER_STYLE.OUTLINE;
  const art = await drawArt({ bytes: params.bytes, margin: hasOutline ? STICKER_MARGIN + STICKER_OUTLINE_WIDTH : STICKER_MARGIN });
  return hasOutline ? addWhiteOutline(art) : art;
}

// Draws the brand image on a transparent 512 × 512 canvas, fitted inside the margin and never cropped or stretched.
export async function renderStickerWebp(params: { readonly bytes: Uint8Array; readonly style: StickerStyle }): Promise<Buffer> {
  try {
    const canvas = await drawCanvas(params);
    for (const quality of QUALITY_STEPS) {
      const webp = await sharp(canvas).webp({ quality, alphaQuality: 100, effort: 4 }).toBuffer();
      if (webp.byteLength <= MAXIMUM_STICKER_BYTES) return webp;
    }
  } catch {
    throw new StickerGenerationError();
  }
  throw new StickerGenerationError();
}
