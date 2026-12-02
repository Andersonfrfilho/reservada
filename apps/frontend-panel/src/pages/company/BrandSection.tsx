// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { CompanyData, CompanyTheme, ThemePreset } from '@/api/companyApi';

import { BrandUploader } from './BrandUploader';
import { DarkThemeSection } from './DarkThemeSection';
import { LogoThemeSection } from './LogoThemeSection';
import { ThemeEditor } from './ThemeEditor';
import { ThemePresetsSection } from './ThemePresetsSection';

type BrandSectionProps = { readonly company: CompanyData; readonly onThemeSaved: (theme: CompanyTheme) => void; readonly onPresetsChanged: (presets: readonly ThemePreset[]) => void };

export function BrandSection({ company, onThemeSaved, onPresetsChanged }: BrandSectionProps): ReactNode {
  return (
    <>
      <BrandUploader />
      <ThemeEditor theme={company.theme} fontPairs={company.fontPairs} onSaved={onThemeSaved} />
      <DarkThemeSection theme={company.theme} onSaved={onThemeSaved} />
      <LogoThemeSection theme={company.theme} onSaved={onThemeSaved} />
      <ThemePresetsSection presets={company.themePresets} isTesterEnabled={company.isThemeTesterEnabled} theme={company.theme} onApplied={onThemeSaved} onChanged={onPresetsChanged} />
    </>
  );
}
