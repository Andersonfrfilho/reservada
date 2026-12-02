// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ThemePresetOption } from '../api/types';
import { isDarkPalette } from '../../../api/src/shared/theme/themeStyles';

// The palette switcher is a staging tool and only lists night palettes (it previews the dark theme): production shows none, whatever the payload carries.
export function selectableThemePresets(params: { readonly environment: string; readonly presets: readonly ThemePresetOption[] | undefined }): readonly ThemePresetOption[] {
  return params.environment === 'production' ? [] : (params.presets ?? []).filter((preset) => isDarkPalette(preset.tokens));
}
