// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Contrast rules mirror apps/api/src/modules/company/companyTheme.ts (the server enforces them; this only shows the result while typing).
export const MINIMUM_TEXT_CONTRAST = 4.5;
export const TEXT_ON_PRIMARY = '#ffffff';
export const TEXT_ON_ACCENT = '#12302f';
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function linearChannel(value: number): number {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function luminanceOf(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => linearChannel(Number.parseInt(hex.slice(start, start + 2), 16)));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(first: string, second: string): number {
  const [lighter = 0, darker = 0] = [luminanceOf(first), luminanceOf(second)].sort((left, right) => right - left);
  return (lighter + 0.05) / (darker + 0.05);
}
