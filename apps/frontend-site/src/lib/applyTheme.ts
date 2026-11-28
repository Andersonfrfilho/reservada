// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildPresetCss, buildThemeCss, isDarkPalette, type PresetColors, type RuntimeTheme } from '../../../api/src/shared/theme/themeStyles';
import { removeStorage, writeStorage } from './safeStorage';

export type { PresetColors, RuntimeTheme };

const FONTS_LINK_ID = 'tenant-theme-fonts';
export const PRESET_STYLES_STORAGE_KEY = 'reservada-theme-preset-styles';

// public/theme-boot.js (staging only) applies the stored palette before the first paint and leaves its sheet here for React to take over.
type BootedPreset = { readonly sheet: CSSStyleSheet; readonly isDark: boolean; readonly isSavedThemeDark: boolean };
const bootedPreset = (window as unknown as { __reservadaPreset?: BootedPreset }).__reservadaPreset;

// The API writes the saved theme's scheme into <html> with the first byte, so the first paint already has it.
let isSavedThemeDark = bootedPreset?.isSavedThemeDark ?? document.documentElement.dataset['scheme'] === 'dark';
let isOverlayDark: boolean | undefined = bootedPreset?.isDark;
const schemeListeners = new Set<() => void>();

function publishScheme(): void {
  document.documentElement.dataset['scheme'] = getIsDarkScheme() ? 'dark' : 'light';
  for (const listener of schemeListeners) listener();
}

export function getIsDarkScheme(): boolean {
  return isOverlayDark ?? isSavedThemeDark;
}

export function subscribeToScheme(listener: () => void): () => void {
  schemeListeners.add(listener);
  return () => { schemeListeners.delete(listener); };
}

function upsertInHead<TElement extends HTMLElement>(params: { readonly id: string; readonly create: () => TElement }): TElement {
  const existing = document.getElementById(params.id) as TElement | null;
  if (existing) return existing;
  const created = params.create();
  created.id = params.id;
  document.head.append(created);
  return created;
}

// A constructed stylesheet is not an inline <style>, so the page's `style-src` (no 'unsafe-inline') lets it through.
const themeSheet = new CSSStyleSheet();

function applyThemeSheet(css: string): void {
  themeSheet.replaceSync(css);
  orderThemeSheets();
}

// A palette being tried on staging sits in its own sheet, adopted after the saved theme's, so it wins without touching the saved one.
const presetSheet = bootedPreset?.sheet ?? new CSSStyleSheet();

export function applyPresetOverlay(colors: PresetColors | undefined): void {
  const css = colors ? buildPresetCss(colors) : '';
  isOverlayDark = colors ? isDarkPalette(colors) : undefined;
  publishScheme();
  presetSheet.replaceSync(css);
  orderThemeSheets();
  if (colors) writeStorage(PRESET_STYLES_STORAGE_KEY, JSON.stringify({ css, isDark: isOverlayDark }));
  else removeStorage(PRESET_STYLES_STORAGE_KEY);
}

// The saved theme can arrive after the palette being tried; the palette must stay last so it always wins.
function orderThemeSheets(): void {
  const others = document.adoptedStyleSheets.filter((sheet) => sheet !== themeSheet && sheet !== presetSheet);
  document.adoptedStyleSheets = [...others, themeSheet, presetSheet];
}

// Runs again on every change; an unset theme removes everything and the product look returns.
export function applyTheme(theme: RuntimeTheme | undefined): void {
  const css = theme ? buildThemeCss(theme) : '';
  isSavedThemeDark = theme ? isDarkPalette(theme) : false;
  publishScheme();
  applyThemeSheet(css);
  const stylesheetUrl = theme?.fonts?.stylesheetUrl ?? null;
  const link = document.getElementById(FONTS_LINK_ID) as HTMLLinkElement | null;
  if (!stylesheetUrl) { link?.remove(); return; }
  const target = upsertInHead({ id: FONTS_LINK_ID, create: () => Object.assign(document.createElement('link'), { rel: 'stylesheet' }) });
  if (target.href !== stylesheetUrl) target.href = stylesheetUrl;
}
