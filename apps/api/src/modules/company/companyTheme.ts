// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ThemeColors, ThemeSettings } from '@/infra/database/schema';

import { FONT_PAIRS, type FontPair } from './company.constant';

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

export function findFontPair(id: string | undefined): FontPair | undefined {
  return FONT_PAIRS.find((pair) => pair.id === id);
}

export type PublicDarkTheme = {
  readonly primaryColor: string; readonly accentColor: string; readonly backgroundColor: string; readonly surfaceColor: string; readonly inkColor: string;
  readonly lineColor?: string; readonly onPrimaryColor?: string;
};

export type PublicTheme = {
  readonly primaryColor: string | null;
  readonly accentColor: string | null;
  readonly backgroundColor: string | null;
  readonly surfaceColor: string | null;
  readonly inkColor: string | null;
  readonly lineColor: string | null;
  readonly onPrimaryColor: string | null;
  readonly dark: PublicDarkTheme | null;
  readonly isLogoFollowingTheme: boolean;
  readonly fonts: { readonly headingFamily: string; readonly bodyFamily: string; readonly stylesheetUrl: string | null } | null;
};

// What the site and panel apply at runtime; everything unset stays the product look.
// A night palette that misses any of the five main colors is ignored: partial colors would leave the light ones showing through.
export function buildPublicDarkTheme(dark: ThemeColors | undefined): PublicDarkTheme | null {
  if (!dark?.primaryColor || !dark.accentColor || !dark.backgroundColor || !dark.surfaceColor || !dark.inkColor) return null;
  return {
    primaryColor: dark.primaryColor, accentColor: dark.accentColor, backgroundColor: dark.backgroundColor, surfaceColor: dark.surfaceColor, inkColor: dark.inkColor,
    ...(dark.lineColor ? { lineColor: dark.lineColor } : {}), ...(dark.onPrimaryColor ? { onPrimaryColor: dark.onPrimaryColor } : {}),
  };
}

export function buildPublicTheme(theme: ThemeSettings | undefined): PublicTheme {
  const pair = findFontPair(theme?.fontPairId);
  return {
    primaryColor: theme?.primaryColor ?? null,
    accentColor: theme?.accentColor ?? null,
    backgroundColor: theme?.backgroundColor ?? null,
    surfaceColor: theme?.surfaceColor ?? null,
    inkColor: theme?.inkColor ?? null,
    lineColor: theme?.lineColor ?? null,
    onPrimaryColor: theme?.onPrimaryColor ?? null,
    dark: buildPublicDarkTheme(theme?.dark),
    isLogoFollowingTheme: theme?.isLogoFollowingTheme === true,
    fonts: pair ? { headingFamily: pair.headingFamily, bodyFamily: pair.bodyFamily, stylesheetUrl: pair.stylesheetUrl } : null,
  };
}
