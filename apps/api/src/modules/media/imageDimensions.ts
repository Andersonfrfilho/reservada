// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const MAXIMUM_IMAGE_SIDE = 4096;
export const MAXIMUM_IMAGE_PIXELS = MAXIMUM_IMAGE_SIDE * MAXIMUM_IMAGE_SIDE;

export type ImageDimensions = { readonly width: number; readonly height: number };

const PNG_HEADER_BYTES = 24;
const WEBP_DATA_OFFSET = 20;
// Start-of-frame markers carry the size; C4 (huffman table), C8 and CC are not frames.
const NON_FRAME_MARKERS = new Set([0xc4, 0xc8, 0xcc]);
const STANDALONE_MARKERS = new Set([0x01, 0xd8, 0xd9]);

function readUint32BigEndian(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) * 2 ** 24) + ((bytes[offset + 1] ?? 0) << 16) + ((bytes[offset + 2] ?? 0) << 8) + (bytes[offset + 3] ?? 0));
}

function readUint16BigEndian(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) + (bytes[offset + 1] ?? 0);
}

function readUint24LittleEndian(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) + ((bytes[offset + 1] ?? 0) << 8) + ((bytes[offset + 2] ?? 0) << 16);
}

function readPngDimensions(bytes: Uint8Array): ImageDimensions | undefined {
  if (bytes.byteLength < PNG_HEADER_BYTES || new TextDecoder().decode(bytes.slice(12, 16)) !== 'IHDR') return undefined;
  return { width: readUint32BigEndian(bytes, 16), height: readUint32BigEndian(bytes, 20) };
}

function readJpegDimensions(bytes: Uint8Array): ImageDimensions | undefined {
  let offset = 2;
  while (offset + 4 <= bytes.byteLength) {
    if (bytes[offset] !== 0xff) return undefined;
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xff) { offset += 1; continue; }
    if (STANDALONE_MARKERS.has(marker) || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && !NON_FRAME_MARKERS.has(marker)) {
      return offset + 9 <= bytes.byteLength ? { height: readUint16BigEndian(bytes, offset + 5), width: readUint16BigEndian(bytes, offset + 7) } : undefined;
    }
    offset += 2 + readUint16BigEndian(bytes, offset + 2);
  }
  return undefined;
}

function readWebpDimensions(bytes: Uint8Array): ImageDimensions | undefined {
  const chunk = new TextDecoder().decode(bytes.slice(12, 16));
  const data = WEBP_DATA_OFFSET;
  if (chunk === 'VP8X' && bytes.byteLength >= data + 10) {
    return { width: readUint24LittleEndian(bytes, data + 4) + 1, height: readUint24LittleEndian(bytes, data + 7) + 1 };
  }
  if (chunk === 'VP8L' && bytes.byteLength >= data + 5 && bytes[data] === 0x2f) {
    const packed = (bytes[data + 1] ?? 0) + ((bytes[data + 2] ?? 0) << 8) + ((bytes[data + 3] ?? 0) << 16) + ((bytes[data + 4] ?? 0) * 2 ** 24);
    return { width: (packed % 2 ** 14) + 1, height: (Math.floor(packed / 2 ** 14) % 2 ** 14) + 1 };
  }
  if (chunk === 'VP8 ' && bytes.byteLength >= data + 10 && bytes[data + 3] === 0x9d && bytes[data + 4] === 0x01 && bytes[data + 5] === 0x2a) {
    return { width: (bytes[data + 6] ?? 0) + (((bytes[data + 7] ?? 0) & 0x3f) << 8), height: (bytes[data + 8] ?? 0) + (((bytes[data + 9] ?? 0) & 0x3f) << 8) };
  }
  return undefined;
}

// Reads the size from the header only (the image is never decoded); `undefined` means the header could not be read.
export function readImageDimensions(params: { readonly mime: string; readonly bytes: Uint8Array }): ImageDimensions | undefined {
  if (params.mime === 'image/png') return readPngDimensions(params.bytes);
  if (params.mime === 'image/jpeg') return readJpegDimensions(params.bytes);
  if (params.mime === 'image/webp') return readWebpDimensions(params.bytes);
  return undefined;
}

export function isWithinImageLimits(dimensions: ImageDimensions): boolean {
  const { width, height } = dimensions;
  return width > 0 && height > 0 && width <= MAXIMUM_IMAGE_SIDE && height <= MAXIMUM_IMAGE_SIDE && width * height <= MAXIMUM_IMAGE_PIXELS;
}
