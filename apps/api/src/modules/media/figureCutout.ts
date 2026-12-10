// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import sharp from 'sharp';

// A cut-out figure (the assistant peeking behind the chat button) must be transparent all around. Cut-outs made by hand or by
// a model often keep chunks of the original pale background glued to the outline; over the page they show as light patches.
// That background is a pale GREEN-tinted tone. A pale shirt, a white eye or a grey beard are neutral or warm (red at least as
// high as green), so they are never taken, even when they touch the outline through a notch.
// Only matching pixels CONNECTED to the transparent area are removed, so nothing inside the figure is touched.

const MINIMUM_LIGHTNESS = 190;
const MINIMUM_GREEN_OVER_RED = 3;
const BLUE_TOLERANCE = 2;
const MAXIMUM_SPREAD = 40;
const STRAY_SHARE = 0.005;
const CHANNELS = 4;

export type CutoutPixels = { readonly data: Uint8Array; readonly width: number; readonly height: number };

function isPaleBackground(data: Uint8Array, index: number): boolean {
  const red = data[index * CHANNELS] ?? 0;
  const green = data[index * CHANNELS + 1] ?? 0;
  const blue = data[index * CHANNELS + 2] ?? 0;
  const lightness = (red + green + blue) / 3;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return lightness >= MINIMUM_LIGHTNESS && spread <= MAXIMUM_SPREAD && green - red >= MINIMUM_GREEN_OVER_RED && green >= blue - BLUE_TOLERANCE;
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
function eraseConnectedBackground(data: Uint8Array, width: number, height: number): number {
  const pending: number[] = [];
  for (let index = 0; index < width * height; index++) {
    if (!isTransparent(data, index) && isPaleBackground(data, index) && touchesOutside(data, index, width, height)) pending.push(index);
  }
  let erased = 0;
  while (pending.length > 0) {
    const index = pending.pop() as number;
    if (isTransparent(data, index)) continue;
    clear(data, index);
    erased++;
    for (const other of neighboursOf(index, width, height)) {
      if (!isTransparent(data, other) && isPaleBackground(data, other)) pending.push(other);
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
  let changed = eraseConnectedBackground(data, input.width, input.height);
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
