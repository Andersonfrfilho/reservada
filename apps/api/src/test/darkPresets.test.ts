// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';

import { contrastRatio } from '@/modules/company/companyTheme';
import { darkThemeSchema, themePresetsSchema } from '@/modules/company/themePresets';
import { isDarkPalette } from '@/shared/theme/themeStyles';

const PACK = join(import.meta.dir, '../infra/database/tenant-packs/pousada-exemplo/tenant.json');
const pack = JSON.parse(readFileSync(PACK, 'utf8')) as { siteSettings: { themePresets: unknown }; defaultDarkThemePresetId: string };
const presets = themePresetsSchema.parse(pack.siteSettings.themePresets);

describe('night presets of the demo pack', () => {
  test('there are four dark palettes and the default points at one', () => {
    expect(presets).toHaveLength(4);
    expect(presets.every((preset) => isDarkPalette(preset.tokens))).toBe(true);
    expect(presets.some((preset) => preset.id === pack.defaultDarkThemePresetId)).toBe(true);
  });

  test.each(presets.map((preset) => [preset.id, preset.tokens] as const))('%s keeps text at 4.5:1 and UI at 3:1', (_id, tokens) => {
    const { primaryColor, accentColor, backgroundColor, surfaceColor, inkColor, lineColor = '', onPrimaryColor = '' } = tokens;
    for (const [foreground, background] of [[inkColor, backgroundColor], [inkColor, surfaceColor], [inkColor, accentColor], [primaryColor, backgroundColor], [primaryColor, surfaceColor], [onPrimaryColor, primaryColor]] as const) {
      expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(lineColor, backgroundColor)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lineColor, surfaceColor)).toBeGreaterThanOrEqual(3);
  });
});

describe('darkThemeSchema', () => {
  const VALID = { primaryColor: '#e2c97e', accentColor: '#24345a', backgroundColor: '#0d1526', surfaceColor: '#16213a', inkColor: '#e8ecf6' };

  test('accepts a complete readable night palette, deriving the button text', () => {
    expect(darkThemeSchema.safeParse(VALID).success).toBe(true);
  });

  test('refuses a missing color, a light page and low contrast', () => {
    expect(darkThemeSchema.safeParse({ ...VALID, surfaceColor: undefined }).success).toBe(false);
    expect(darkThemeSchema.safeParse({ ...VALID, backgroundColor: '#ffffff', surfaceColor: '#f5f5f5', inkColor: '#111111' }).success).toBe(false);
    expect(darkThemeSchema.safeParse({ ...VALID, primaryColor: '#1a2a4a' }).success).toBe(false);
  });
});
