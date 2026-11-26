// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ThemeSettings } from '@/infra/database/schema';

import { FONT_PAIRS, MINIMUM_TEXT_CONTRAST, THEME_TEXT_ON_ACCENT, THEME_TEXT_ON_PRIMARY, type FontPair } from './company.constant';

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function linearChannel(value: number): number {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function luminanceOf(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => linearChannel(Number.parseInt(hex.slice(start, start + 2), 16)));
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
}

// WCAG 2.x contrast ratio between two #rrggbb colors.
export function contrastRatio(first: string, second: string): number {
  const [lighter, darker] = [luminanceOf(first), luminanceOf(second)].sort((left, right) => right - left);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

export function primaryColorProblem(color: string): string | undefined {
  return contrastRatio(color, THEME_TEXT_ON_PRIMARY) >= MINIMUM_TEXT_CONTRAST ? undefined : 'Cor escura demais para o texto branco dos botões: escolha uma mais escura (contraste mínimo 4,5:1).';
}

export function accentColorProblem(color: string): string | undefined {
  return contrastRatio(color, THEME_TEXT_ON_ACCENT) >= MINIMUM_TEXT_CONTRAST ? undefined : 'Cor escura demais para o texto sobre ela: escolha uma mais clara (contraste mínimo 4,5:1).';
}

export function findFontPair(id: string | undefined): FontPair | undefined {
  return FONT_PAIRS.find((pair) => pair.id === id);
}

export type PublicTheme = {
  readonly primaryColor: string | null;
  readonly accentColor: string | null;
  readonly fonts: { readonly headingFamily: string; readonly bodyFamily: string; readonly stylesheetUrl: string | null } | null;
};

// What the site and panel apply at runtime; everything unset stays the product look.
export function buildPublicTheme(theme: ThemeSettings | undefined): PublicTheme {
  const pair = findFontPair(theme?.fontPairId);
  return {
    primaryColor: theme?.primaryColor ?? null,
    accentColor: theme?.accentColor ?? null,
    fonts: pair ? { headingFamily: pair.headingFamily, bodyFamily: pair.bodyFamily, stylesheetUrl: pair.stylesheetUrl } : null,
  };
}
