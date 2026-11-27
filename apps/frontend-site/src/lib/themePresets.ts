// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ThemePresetOption } from '../api/types';

// The palette switcher is a staging tool: production shows none, whatever the payload carries.
export function selectableThemePresets(params: { readonly environment: string; readonly presets: readonly ThemePresetOption[] | undefined }): readonly ThemePresetOption[] {
  return params.environment === 'production' ? [] : params.presets ?? [];
}
