// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

const STAGING_EMOJI = '🚧';
const EMOJI_FONT_FAMILY = 'Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif';
const CANVAS = 64;
// The company's icon steps back to the top-right corner and the 🚧 takes the bottom-left one; the glyph is wider than its font-size, hence the room.
const ICON_SCALE = 0.78;
const EMOJI_SCALE = 0.56;
const EMOJI_HALF_WIDTH = 0.62;
const EMOJI_HALF_HEIGHT = 0.56;

export const STAGING_FAVICON_CONTENT_SECURITY_POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox";

// Outside production the tab icon is the company's own icon (embedded as a data URI, so nothing external loads) with the 🚧 over it.
export function buildStagingFavicon(params: { readonly mime: string; readonly bytes: Uint8Array }): string {
  const iconSize = CANVAS * ICON_SCALE;
  const emojiSize = CANVAS * EMOJI_SCALE;
  const dataUri = `data:${params.mime};base64,${Buffer.from(params.bytes).toString('base64')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}" role="img" aria-label="Ambiente de homologação">`
    + `<image href="${dataUri}" x="${CANVAS - iconSize}" y="0" width="${iconSize}" height="${iconSize}" preserveAspectRatio="xMidYMid meet"/>`
    + `<text x="${emojiSize * EMOJI_HALF_WIDTH}" y="${CANVAS - emojiSize * EMOJI_HALF_HEIGHT}" font-size="${emojiSize}" text-anchor="middle" dominant-baseline="central" font-family="${EMOJI_FONT_FAMILY}">${STAGING_EMOJI}</text></svg>\n`;
}
