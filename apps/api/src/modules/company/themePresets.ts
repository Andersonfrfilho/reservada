// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { ThemeColors, ThemePreset } from '@/infra/database/schema';

import { isDarkPalette, readableOnPrimary } from '@/shared/theme/themeStyles';

import { MINIMUM_TEXT_CONTRAST, THEME_TEXT_ON_ACCENT, THEME_TEXT_ON_PRIMARY } from './company.constant';
import { HEX_COLOR_PATTERN, contrastRatio } from './companyTheme';

export const MAXIMUM_THEME_PRESETS = 12;
export const THEME_PRESET_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

type ColorProblem = { readonly path: keyof ThemeColors; readonly message: string };

function isReadable(params: { readonly foreground: string; readonly background: string }): boolean {
  return contrastRatio(params.foreground, params.background) >= MINIMUM_TEXT_CONTRAST;
}

// Only the pairs whose two colors are set are checked; an unset color keeps the product value and was already checked against it.
export function themeColorProblems(colors: ThemeColors): ColorProblem[] {
  const { primaryColor, accentColor, backgroundColor, surfaceColor, inkColor, onPrimaryColor } = colors;
  const problems: ColorProblem[] = [];
  const textOnPrimary = onPrimaryColor ?? THEME_TEXT_ON_PRIMARY;
  const ink = inkColor ?? THEME_TEXT_ON_ACCENT;
  if (primaryColor && !isReadable({ foreground: primaryColor, background: textOnPrimary })) {
    problems.push({ path: onPrimaryColor ? 'onPrimaryColor' : 'primaryColor', message: 'O texto dos botões não tem contraste suficiente com a cor principal (mínimo 4,5:1).' });
  }
  if (accentColor && !isReadable({ foreground: accentColor, background: ink })) {
    problems.push({ path: 'accentColor', message: 'O texto não tem contraste suficiente com a cor de apoio (mínimo 4,5:1).' });
  }
  for (const [path, background] of [['backgroundColor', backgroundColor], ['surfaceColor', surfaceColor]] as const) {
    if (!background) continue;
    if (inkColor && !isReadable({ foreground: inkColor, background })) problems.push({ path, message: 'O texto não tem contraste suficiente com este fundo (mínimo 4,5:1).' });
    if (primaryColor && !isReadable({ foreground: primaryColor, background })) problems.push({ path, message: 'Links e botões na cor principal não têm contraste suficiente com este fundo (mínimo 4,5:1).' });
  }
  return problems;
}

// A dark palette that names no text color for its buttons gets the one the site derives (CSS builds it the same way), not white.
export function paletteProblems(colors: ThemeColors): ColorProblem[] {
  const isDark = isDarkPalette(colors);
  return themeColorProblems(isDark && !colors.onPrimaryColor ? { ...colors, onPrimaryColor: readableOnPrimary(colors) } : colors);
}

export const optionalHexColor = z.string().trim().default('').transform((value) => value.toLowerCase())
  .refine((value) => value === '' || HEX_COLOR_PATTERN.test(value), 'Use uma cor no formato #rrggbb')
  .transform((value) => value || undefined);

const requiredHexColor = z.string().trim().regex(HEX_COLOR_PATTERN, 'Use uma cor no formato #rrggbb').transform((value) => value.toLowerCase());

// A night palette must be complete: any main color left out would let the light value show through on a dark page.
export const darkThemeSchema = z.object({
  primaryColor: requiredHexColor, accentColor: requiredHexColor, backgroundColor: requiredHexColor, surfaceColor: requiredHexColor, inkColor: requiredHexColor,
  lineColor: optionalHexColor, onPrimaryColor: optionalHexColor,
}).superRefine((dark, context) => {
  for (const problem of paletteProblems(dark)) context.addIssue({ code: 'custom', path: [problem.path], message: problem.message });
  if (!isDarkPalette(dark)) context.addIssue({ code: 'custom', path: ['inkColor'], message: 'No tema escuro o texto precisa ser mais claro que o fundo.' });
});

export const themePresetSchema = z.object({
  id: z.string().trim().min(1).max(40).regex(THEME_PRESET_ID_PATTERN, 'Use minúsculas, números e hífen'),
  label: z.string().trim().min(1, 'Informe o nome da paleta').max(40),
  tokens: z.object({
    primaryColor: requiredHexColor, accentColor: requiredHexColor, backgroundColor: requiredHexColor, surfaceColor: requiredHexColor, inkColor: requiredHexColor,
    lineColor: requiredHexColor.optional(), onPrimaryColor: requiredHexColor.optional(),
  }),
}).superRefine((preset, context) => {
  for (const problem of paletteProblems(preset.tokens)) context.addIssue({ code: 'custom', path: ['tokens', problem.path], message: problem.message });
});

export const themePresetsSchema = z.array(themePresetSchema).max(MAXIMUM_THEME_PRESETS).superRefine((presets, context) => {
  const seen = new Set<string>();
  presets.forEach((preset, index) => {
    if (seen.has(preset.id)) context.addIssue({ code: 'custom', path: [index, 'id'], message: 'Identificador repetido' });
    seen.add(preset.id);
  });
});

// Presets exist to compare palettes while testing: the production site never receives them.
export function buildPublicThemePresets(params: { readonly presets: readonly ThemePreset[] | undefined; readonly isProduction: boolean; readonly isEnabled?: boolean | undefined }): readonly ThemePreset[] {
  return params.isProduction || params.isEnabled === false ? [] : params.presets ?? [];
}
