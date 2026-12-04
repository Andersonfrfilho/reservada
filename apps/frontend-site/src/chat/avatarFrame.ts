// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

export type FrameRect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

// Where the picture lands in a square frame: it covers the whole circle (no gradient showing through gaps),
// centred sideways; a tall figure is anchored at the top so the head and hat stay in view.
export function coverRect(params: { readonly imageWidth: number; readonly imageHeight: number; readonly size: number }): FrameRect {
  const { imageWidth, imageHeight, size } = params;
  if (imageWidth <= 0 || imageHeight <= 0) return { x: 0, y: 0, width: size, height: size };
  const scale = size / Math.min(imageWidth, imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  const x = (size - width) / 2;
  const y = height > width ? 0 : (size - height) / 2;
  return { x, y, width, height };
}
