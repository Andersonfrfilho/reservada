// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Header-only images: enough for the size check, which never decodes pixels. `marker` makes two images differ.

function uint32BigEndian(value: number): number[] {
  return [Math.floor(value / 2 ** 24) % 256, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

export function buildPng(params: { readonly width: number; readonly height: number; readonly marker?: number }): Uint8Array {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const header = [...uint32BigEndian(13), 0x49, 0x48, 0x44, 0x52, ...uint32BigEndian(params.width), ...uint32BigEndian(params.height), 8, 6, 0, 0, 0, 0, 0, 0, 0];
  return new Uint8Array([...signature, ...header, params.marker ?? 0]);
}

export function buildJpeg(params: { readonly width: number; readonly height: number }): Uint8Array {
  const segment = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
  const frame = [0xff, 0xc0, 0x00, 0x0b, 0x08, (params.height >> 8) & 0xff, params.height & 0xff, (params.width >> 8) & 0xff, params.width & 0xff, 0x01, 0x01, 0x11, 0x00];
  return new Uint8Array([0xff, 0xd8, ...segment, ...frame, 0xff, 0xd9]);
}

type WebpKind = 'VP8X' | 'VP8L' | 'VP8 ';

export function buildWebp(params: { readonly kind: WebpKind; readonly width: number; readonly height: number }): Uint8Array {
  const text = (value: string): number[] => [...new TextEncoder().encode(value)];
  const littleEndian24 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff];
  let data: number[];
  if (params.kind === 'VP8X') data = [0, 0, 0, 0, ...littleEndian24(params.width - 1), ...littleEndian24(params.height - 1)];
  else if (params.kind === 'VP8L') {
    const packed = (params.width - 1) + (params.height - 1) * 2 ** 14;
    data = [0x2f, packed % 256, Math.floor(packed / 256) % 256, Math.floor(packed / 65_536) % 256, Math.floor(packed / 16_777_216) % 256];
  } else data = [0, 0, 0, 0x9d, 0x01, 0x2a, params.width & 0xff, (params.width >> 8) & 0x3f, params.height & 0xff, (params.height >> 8) & 0x3f];
  return new Uint8Array([...text('RIFF'), 0, 0, 0, 0, ...text('WEBP'), ...text(params.kind), data.length, 0, 0, 0, ...data]);
}
