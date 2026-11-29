// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { escapeHtml } from '@/modules/legal/legalMarkdown';
import type { PublicTheme } from '@/modules/company/companyTheme';
import { buildThemeCss, isDarkPalette } from '@/shared/theme/themeStyles';

export const THEME_CSS_FILE = 'theme.css';
const THEME_BOOT_FILE = 'theme-boot.js';
const FONTS_LINK_ID = 'tenant-theme-fonts';

export type SiteThemeStyles = {
  readonly css: string;
  readonly isDark: boolean;
  // The company has a night palette: the visitor may choose it, and theme-boot.js must restore that choice before the first paint.
  readonly hasDarkPalette: boolean;
  readonly fontsStylesheetUrl: string | null;
  // The company's font stacks (null = the product's), so Chinese pages can add CJK fonts after them.
  readonly fontFamilies?: { readonly heading: string; readonly body: string } | null;
};

export function buildSiteThemeStyles(theme: PublicTheme): SiteThemeStyles {
  return {
    css: buildThemeCss(theme), isDark: isDarkPalette(theme), hasDarkPalette: theme.dark !== null, fontsStylesheetUrl: theme.fonts?.stylesheetUrl ?? null,
    fontFamilies: theme.fonts ? { heading: theme.fonts.headingFamily, body: theme.fonts.bodyFamily } : null,
  };
}

// Changes whenever the saved colors or fonts do, so the link in the page always points at the current sheet.
export function themeStylesVersion(styles: SiteThemeStyles): string {
  return createHash('sha256').update(styles.css).update('\0').update(styles.fontsStylesheetUrl ?? '').digest('hex').slice(0, 16);
}

// The sheet goes last in <head>, after the bundle's own, so the company colors beat the product defaults from the first paint.
export function withSiteTheme(params: { readonly html: string; readonly styles: SiteThemeStyles; readonly prefix: string; readonly isPresetTestingEnabled: boolean }): string {
  const { styles, prefix } = params;
  const tags: string[] = [];
  if (styles.css !== '') tags.push(`<link rel="stylesheet" href="${prefix}/${THEME_CSS_FILE}?v=${themeStylesVersion(styles)}" />`);
  if (styles.fontsStylesheetUrl) tags.push(`<link id="${FONTS_LINK_ID}" rel="stylesheet" href="${escapeHtml(styles.fontsStylesheetUrl)}" />`);
  if (params.isPresetTestingEnabled || styles.hasDarkPalette) tags.push(`<script src="${prefix}/${THEME_BOOT_FILE}"></script>`);
  const scheme = styles.isDark ? 'dark' : 'light';
  const flags = `${styles.hasDarkPalette ? ' data-dark-palette="true"' : ''}${params.isPresetTestingEnabled ? ' data-theme-presets="true"' : ''}`;
  return params.html
    .replace('<html', () => `<html data-scheme="${scheme}"${flags}`)
    .replace('</head>', () => `${tags.join('')}</head>`);
}
