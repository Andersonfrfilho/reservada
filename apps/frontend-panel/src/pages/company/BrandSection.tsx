// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { CompanyData, CompanyTheme } from '@/api/companyApi';

import { BrandUploader } from './BrandUploader';
import { ThemeEditor } from './ThemeEditor';

type BrandSectionProps = { readonly company: CompanyData; readonly onThemeSaved: (theme: CompanyTheme) => void };

export function BrandSection({ company, onThemeSaved }: BrandSectionProps): ReactNode {
  return (
    <>
      <BrandUploader />
      <ThemeEditor theme={company.theme} fontPairs={company.fontPairs} onSaved={onThemeSaved} />
    </>
  );
}
