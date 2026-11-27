// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import sharp from 'sharp';

import type { TenantMedia } from '@/modules/media/tenantMedia.store';

const CANVAS = 192;
const MARK_SIZE = 150;
const MARK_OFFSET = CANVAS - MARK_SIZE;
const MARK_SOURCE_PIXELS = 300;
const MAXIMUM_CACHED_ICONS = 24;

export const ENVIRONMENT_FAVICON_FILES = {
  'favicon-staging.svg': { format: 'svg' },
  'favicon-staging-64.png': { format: 'png', size: 64 },
  'apple-touch-icon-staging.png': { format: 'png', size: 180 },
} as const;
export type EnvironmentFaviconFile = keyof typeof ENVIRONMENT_FAVICON_FILES;

export function isEnvironmentFaviconFile(name: string): name is EnvironmentFaviconFile {
  return Object.hasOwn(ENVIRONMENT_FAVICON_FILES, name);
}

// Own drawing of the 🚧 emoji: the runtime image has no emoji font, and a vector renders the same in every browser and in the PNGs.
const CONSTRUCTION_BARRIER = `<g transform="translate(4 70) scale(1.19)">
<defs><pattern id="stripes" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="24" height="24" fill="#ffffff"/><rect width="12" height="24" fill="#f5a31a"/></pattern></defs>
<rect x="12" y="38" width="12" height="60" rx="2" fill="#4b4f56"/><rect x="76" y="38" width="12" height="60" rx="2" fill="#4b4f56"/>
<rect x="2" y="14" width="96" height="24" rx="4" fill="url(#stripes)" stroke="#33363b" stroke-width="3"/>
<rect x="2" y="44" width="96" height="24" rx="4" fill="url(#stripes)" stroke="#33363b" stroke-width="3"/>
</g>`;

type Rendered = { readonly mime: string; readonly bytes: Buffer };
const renderedCache = new Map<string, Rendered>();

async function toMarkDataUri(icon: TenantMedia): Promise<string> {
  const png = await sharp(icon.bytes).resize(MARK_SOURCE_PIXELS, MARK_SOURCE_PIXELS, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

// The company's mark at ~78% pushed to the top-right corner, the 🚧 at ~62% in the bottom-left corner, all inside the icon bounds.
export async function renderEnvironmentFavicon(params: { readonly icon: TenantMedia; readonly file: EnvironmentFaviconFile }): Promise<Rendered> {
  const key = `${createHash('sha256').update(params.icon.bytes).digest('hex')}:${params.file}`;
  const cached = renderedCache.get(key);
  if (cached) return cached;
  const target = ENVIRONMENT_FAVICON_FILES[params.file];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" role="img" aria-label="Ambiente de homologação">`
    + `<image href="${await toMarkDataUri(params.icon)}" x="${MARK_OFFSET}" y="0" width="${MARK_SIZE}" height="${MARK_SIZE}" preserveAspectRatio="xMidYMid meet"/>${CONSTRUCTION_BARRIER}</svg>`;
  const rendered: Rendered = target.format === 'svg'
    ? { mime: 'image/svg+xml', bytes: Buffer.from(svg) }
    : { mime: 'image/png', bytes: await sharp(Buffer.from(svg), { density: (72 * target.size) / CANVAS * 2 }).resize(target.size, target.size).png().toBuffer() };
  if (renderedCache.size >= MAXIMUM_CACHED_ICONS) renderedCache.clear();
  renderedCache.set(key, rendered);
  return rendered;
}
