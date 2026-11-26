// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const REPOSITORY_ROOT = resolve(import.meta.dir, '../..');
const SOURCE_DIRECTORY = resolve(REPOSITORY_ROOT, 'docs/preview/assets');
const STAGING_EMOJI = '🚧';
const EMOJI_FONT_FAMILY = 'Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif';
/** Mesmo desenho do painel da AdA: a marca recua para o canto de trás e o 🚧 ocupa o canto da frente. */
const ICON_SCALE = 0.78;
const EMOJI_SCALE = 0.56;
/** O glifo colorido sai mais largo que o font-size: sem essa folga o 🚧 fica cortado na borda. */
const EMOJI_HALF_WIDTH = 0.62;
const EMOJI_HALF_HEIGHT = 0.56;

type ParsedSvg = { readonly viewBox: readonly [number, number, number, number]; readonly body: string };

function parseSvg(source: string): ParsedSvg {
  const viewBoxMatch = /viewBox="([^"]+)"/.exec(source);
  const bodyMatch = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(source);
  if (!viewBoxMatch?.[1] || bodyMatch?.[1] === undefined) throw new Error('SVG sem viewBox ou corpo');
  const [x = 0, y = 0, width = 0, height = 0] = viewBoxMatch[1].trim().split(/\s+/).map(Number);
  return { viewBox: [x, y, width, height], body: bodyMatch[1] };
}

function emoji(params: { readonly x: number; readonly y: number; readonly size: number }): string {
  return `<text x="${params.x}" y="${params.y}" font-size="${params.size}" text-anchor="middle" dominant-baseline="central" font-family="${EMOJI_FONT_FAMILY}">${STAGING_EMOJI}</text>`;
}

function buildFavicon(mark: ParsedSvg): string {
  const canvas = 64;
  const iconSize = canvas * ICON_SCALE;
  const emojiSize = canvas * EMOJI_SCALE;
  const [x, y, width, height] = mark.viewBox;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvas} ${canvas}" role="img" aria-label="Sítio da Véinha — ambiente de homologação"><svg x="${canvas - iconSize}" y="0" width="${iconSize}" height="${iconSize}" viewBox="${x} ${y} ${width} ${height}">${mark.body}</svg>${emoji({ x: emojiSize * EMOJI_HALF_WIDTH, y: canvas - emojiSize * EMOJI_HALF_HEIGHT, size: emojiSize })}</svg>\n`;
}

/**
 * Dentro do arco, no canto inferior esquerdo da ilustração (sobre o ombro), como marcado pelo dono.
 * Medido no logo de 1120×1824; o canvas não cresce, então o selo nunca fica para fora.
 */
const LOGO_BADGE = { centerXRatio: 0.244, centerYRatio: 0.5855, sizeRatio: 0.357 } as const;

function buildLogo(logo: ParsedSvg): string {
  const [x, y, width, height] = logo.viewBox;
  const center = { x: x + width * LOGO_BADGE.centerXRatio, y: y + height * LOGO_BADGE.centerYRatio };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" role="img" aria-label="Sítio da Véinha — ambiente de homologação">${logo.body}${emoji({ ...center, size: width * LOGO_BADGE.sizeRatio })}</svg>\n`;
}

async function readSvg(name: string): Promise<ParsedSvg> {
  return parseSvg(await readFile(resolve(SOURCE_DIRECTORY, name), 'utf8'));
}

async function writeAll(params: { readonly content: string; readonly paths: readonly string[] }): Promise<void> {
  await Promise.all(params.paths.map((path) => writeFile(resolve(REPOSITORY_ROOT, path), params.content)));
}

const [mark, logo] = await Promise.all([readSvg('logo-veinha-mark.svg'), readSvg('logo-veinha.svg')]);
const markSource = await readFile(resolve(SOURCE_DIRECTORY, 'logo-veinha-mark.svg'), 'utf8');

await Promise.all([
  writeAll({ content: markSource, paths: ['apps/frontend-site/public/favicon.svg', 'apps/frontend-panel/public/favicon.svg'] }),
  writeAll({
    content: buildFavicon(mark),
    paths: ['apps/frontend-site/public/favicon-staging.svg', 'apps/frontend-panel/public/favicon-staging.svg', 'docs/preview/assets/favicon-veinha-staging.svg'],
  }),
  writeAll({ content: buildLogo(logo), paths: ['docs/preview/assets/logo-veinha-staging.svg'] }),
]);
