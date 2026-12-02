// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { ThemePresetOption } from '../api/types';
import { selectableThemePresets } from './themePresets';

const PRESET: ThemePresetOption = { id: 'ceu', label: 'Céu', tokens: { primaryColor: '#e2c97e', accentColor: '#24345a', backgroundColor: '#0d1526', surfaceColor: '#16213a', inkColor: '#e8ecf6' } };
const LIGHT_PRESET: ThemePresetOption = { id: 'rosa', label: 'Rosa', tokens: { primaryColor: '#0f6f79', accentColor: '#f7c8b4', backgroundColor: '#fde4d9', surfaceColor: '#fff6f0', inkColor: '#23343a' } };

describe('selectableThemePresets', () => {
  test('hides the switcher in production even when presets arrive', () => {
    expect(selectableThemePresets({ environment: 'production', presets: [PRESET] })).toEqual([]);
  });

  test('offers the presets on staging and development', () => {
    expect(selectableThemePresets({ environment: 'staging', presets: [PRESET] })).toEqual([PRESET]);
    expect(selectableThemePresets({ environment: 'development', presets: [PRESET] })).toEqual([PRESET]);
  });

  test('lists only dark palettes: light ones stay in the data but leave the tester', () => {
    expect(selectableThemePresets({ environment: 'staging', presets: [LIGHT_PRESET, PRESET] })).toEqual([PRESET]);
  });

  test('offers nothing when the company has no presets', () => {
    expect(selectableThemePresets({ environment: 'staging', presets: undefined })).toEqual([]);
    expect(selectableThemePresets({ environment: 'staging', presets: [] })).toEqual([]);
  });
});
