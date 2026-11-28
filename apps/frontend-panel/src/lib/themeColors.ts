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

// Dark = the text is lighter than the page; mirrors isDarkPalette in apps/api/src/shared/theme/themeStyles.ts.
export function isLighterThan(params: { readonly color: string; readonly other: string }): boolean {
  return luminanceOf(params.color) > luminanceOf(params.other);
}

export type DarkThemeColors = {
  readonly primaryColor: string; readonly accentColor: string; readonly backgroundColor: string; readonly surfaceColor: string; readonly inkColor: string; readonly onPrimaryColor: string;
};

// Same pairs the server checks (themeColorProblems); all colors must be complete #rrggbb. An empty list means the palette can be saved.
export function darkThemeProblems(colors: DarkThemeColors): readonly string[] {
  const { primaryColor, accentColor, backgroundColor, surfaceColor, inkColor, onPrimaryColor } = colors;
  const problems: string[] = [];
  const check = (message: string, first: string, second: string): void => { if (contrastRatio(first, second) < MINIMUM_TEXT_CONTRAST) problems.push(message); };
  if (!isLighterThan({ color: inkColor, other: backgroundColor })) problems.push('No tema escuro o texto precisa ser mais claro que o fundo.');
  check('O texto dos botões não tem contraste suficiente com a cor principal.', primaryColor, onPrimaryColor);
  check('O texto não tem contraste suficiente com a cor de apoio.', accentColor, inkColor);
  check('O texto não tem contraste suficiente com o fundo.', inkColor, backgroundColor);
  check('O texto não tem contraste suficiente com os cartões.', inkColor, surfaceColor);
  check('Links e botões na cor principal não têm contraste suficiente com o fundo.', primaryColor, backgroundColor);
  check('Links e botões na cor principal não têm contraste suficiente com os cartões.', primaryColor, surfaceColor);
  return problems;
}

// What the site derives when a dark palette names no text color for its buttons: white, the page color or the ink, whichever reads best.
export function readableOnPrimary(params: { readonly primaryColor: string; readonly backgroundColor: string; readonly inkColor: string }): string {
  return ['#ffffff', params.backgroundColor, params.inkColor].reduce((best, candidate) => (contrastRatio(candidate, params.primaryColor) > contrastRatio(best, params.primaryColor) ? candidate : best));
}
