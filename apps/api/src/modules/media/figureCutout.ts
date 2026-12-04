// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import sharp from 'sharp';

// A cut-out figure (the assistant peeking behind the chat button) must be transparent all around. Cut-outs made by hand or by
// a model often keep chunks of the original pale background glued to the outline; over the page they show as light patches.
// The background is a pale, neutral-to-greenish tone: it never covers a warm tone (skin, straw, a pink shirt).
// Only pale pixels CONNECTED to the transparent area are removed, so eyes and teeth inside the figure stay.

const STRICT = { minimumLightness: 195, maximumSpread: 45, greenMargin: 2, blueMargin: 6 } as const;
const LOOSE = { minimumLightness: 170, maximumSpread: 50, greenMargin: 6, blueMargin: 10 } as const;
const HALO_PASSES = 2;
const STRAY_SHARE = 0.005;
const CHANNELS = 4;

type Tone = typeof STRICT | typeof LOOSE;
export type CutoutPixels = { readonly data: Uint8Array; readonly width: number; readonly height: number };

function isPaleBackground(data: Uint8Array, index: number, tone: Tone): boolean {
  const red = data[index * CHANNELS] ?? 0;
  const green = data[index * CHANNELS + 1] ?? 0;
  const blue = data[index * CHANNELS + 2] ?? 0;
  const lightness = (red + green + blue) / 3;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return lightness >= tone.minimumLightness && spread <= tone.maximumSpread && green >= red - tone.greenMargin && green >= blue - tone.blueMargin;
}

function neighboursOf(index: number, width: number, height: number): number[] {
  const column = index % width;
  const row = Math.floor(index / width);
  const found: number[] = [];
  if (column > 0) found.push(index - 1);
  if (column < width - 1) found.push(index + 1);
  if (row > 0) found.push(index - width);
  if (row < height - 1) found.push(index + width);
  return found;
}

const isTransparent = (data: Uint8Array, index: number): boolean => (data[index * CHANNELS + 3] ?? 0) === 0;
const clear = (data: Uint8Array, index: number): void => { data[index * CHANNELS + 3] = 0; };

function touchesOutside(data: Uint8Array, index: number, width: number, height: number): boolean {
  const column = index % width;
  const row = Math.floor(index / width);
  if (column === 0 || row === 0 || column === width - 1 || row === height - 1) return true;
  return neighboursOf(index, width, height).some((other) => isTransparent(data, other));
}

// Grows from the outline inwards through pale pixels only. Returns how many pixels it cleared.
function eraseConnectedBackground(data: Uint8Array, width: number, height: number, tone: Tone): number {
  const pending: number[] = [];
  for (let index = 0; index < width * height; index++) {
    if (!isTransparent(data, index) && isPaleBackground(data, index, tone) && touchesOutside(data, index, width, height)) pending.push(index);
  }
  let erased = 0;
  while (pending.length > 0) {
    const index = pending.pop() as number;
    if (isTransparent(data, index)) continue;
    clear(data, index);
    erased++;
    for (const other of neighboursOf(index, width, height)) {
      if (!isTransparent(data, other) && isPaleBackground(data, other, tone)) pending.push(other);
    }
  }
  return erased;
}

// Specks detached from the figure are leftovers too: anything below a small share of the biggest piece goes.
function eraseStrayPieces(data: Uint8Array, width: number, height: number): number {
  const label = new Int32Array(width * height);
  const pieces: number[][] = [];
  for (let start = 0; start < width * height; start++) {
    if (isTransparent(data, start) || label[start] !== 0) continue;
    const members: number[] = [];
    const stack = [start];
    label[start] = pieces.length + 1;
    while (stack.length > 0) {
      const index = stack.pop() as number;
      members.push(index);
      for (const other of neighboursOf(index, width, height)) {
        if (!isTransparent(data, other) && label[other] === 0) { label[other] = pieces.length + 1; stack.push(other); }
      }
    }
    pieces.push(members);
  }
  const biggest = pieces.reduce((size, members) => Math.max(size, members.length), 0);
  let erased = 0;
  for (const members of pieces) {
    if (members.length >= biggest * STRAY_SHARE || members.length === biggest) continue;
    for (const index of members) clear(data, index);
    erased += members.length;
  }
  return erased;
}

// Pure and idempotent: a clean cut-out comes back with `changedPixels: 0`.
export function cleanCutoutPixels(input: CutoutPixels): { readonly data: Uint8Array; readonly changedPixels: number } {
  const data = new Uint8Array(input.data);
  let changed = eraseConnectedBackground(data, input.width, input.height, STRICT);
  for (let pass = 0; pass < HALO_PASSES; pass++) changed += eraseConnectedBackground(data, input.width, input.height, LOOSE);
  changed += eraseStrayPieces(data, input.width, input.height);
  return { data, changedPixels: changed };
}

// Bytes in, bytes out: an image that cannot be decoded, has no transparency or is already clean comes back untouched.
export async function cleanFigureCutout(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== CHANNELS) return bytes;
    const pixels = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (!pixels.some((_, offset) => offset % CHANNELS === 3 && pixels[offset] === 0)) return bytes;
    const cleaned = cleanCutoutPixels({ data: pixels, width: info.width, height: info.height });
    if (cleaned.changedPixels === 0) return bytes;
    return new Uint8Array(await sharp(Buffer.from(cleaned.data), { raw: { width: info.width, height: info.height, channels: CHANNELS } }).png({ compressionLevel: 9 }).toBuffer());
  } catch {
    return bytes;
  }
}
