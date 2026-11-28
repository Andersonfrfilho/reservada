// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildNightPresetCss, buildThemeCss, isDarkPalette, type PresetColors, type RuntimeTheme } from '../../../api/src/shared/theme/themeStyles';
import { readStorage, removeStorage, writeStorage } from './safeStorage';

export { isDarkPalette };
export type { PresetColors, RuntimeTheme };

const FONTS_LINK_ID = 'tenant-theme-fonts';
export const PRESET_STYLES_STORAGE_KEY = 'reservada-theme-preset-styles';
export const COLOR_MODE_STORAGE_KEY = 'reservada-color-mode';
const COLOR_MODE_ATTRIBUTE = 'colorMode';

// 'unavailable' = the company has no night palette (or a palette from "Testar cores" is overriding everything).
export type ColorModeState = 'unavailable' | 'light' | 'dark';

// public/theme-boot.js (staging only) applies the stored palette before the first paint and leaves its sheet here for React to take over.
type BootedPreset = { readonly sheet: CSSStyleSheet };
const bootedPreset = (window as unknown as { __reservadaPreset?: BootedPreset }).__reservadaPreset;

// The API writes the saved theme's scheme into <html> with the first byte, so the first paint already has it.
// theme-boot.js may have switched the scheme for the night palette; the saved light palette's own scheme is kept in data-saved-scheme.
let isSavedThemeDark = (document.documentElement.dataset['savedScheme'] ?? document.documentElement.dataset['scheme']) === 'dark';
// A palette being tried stands in for the night palette, so the light/dark choice keeps working with it.
let hasNightOverlay = bootedPreset !== undefined;
// The visitor's own choice, per browser; theme-boot.js already restored it into <html> before the first paint.
let hasNightPalette = document.documentElement.dataset['darkPalette'] === 'true';
let isNightChosen = readStorage(COLOR_MODE_STORAGE_KEY) === 'dark';
const schemeListeners = new Set<() => void>();

export function getColorModeState(): ColorModeState {
  if (!hasNightPalette && !hasNightOverlay) return 'unavailable';
  return isNightChosen ? 'dark' : 'light';
}

function publishScheme(): void {
  const { dataset } = document.documentElement;
  dataset['scheme'] = getIsDarkScheme() ? 'dark' : 'light';
  if (getColorModeState() === 'dark') dataset[COLOR_MODE_ATTRIBUTE] = 'dark';
  else delete dataset[COLOR_MODE_ATTRIBUTE];
  for (const listener of schemeListeners) listener();
}

export function getIsDarkScheme(): boolean {
  return getColorModeState() === 'dark' || isSavedThemeDark;
}

export function setColorMode(mode: 'light' | 'dark'): void {
  isNightChosen = mode === 'dark';
  if (isNightChosen) writeStorage(COLOR_MODE_STORAGE_KEY, 'dark');
  else removeStorage(COLOR_MODE_STORAGE_KEY);
  publishScheme();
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
  const css = colors ? buildNightPresetCss(colors) : '';
  hasNightOverlay = colors !== undefined;
  publishScheme();
  presetSheet.replaceSync(css);
  orderThemeSheets();
  if (colors) writeStorage(PRESET_STYLES_STORAGE_KEY, JSON.stringify({ css }));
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
  hasNightPalette = Boolean(theme?.dark);
  publishScheme();
  applyThemeSheet(css);
  const stylesheetUrl = theme?.fonts?.stylesheetUrl ?? null;
  const link = document.getElementById(FONTS_LINK_ID) as HTMLLinkElement | null;
  if (!stylesheetUrl) { link?.remove(); return; }
  const target = upsertInHead({ id: FONTS_LINK_ID, create: () => Object.assign(document.createElement('link'), { rel: 'stylesheet' }) });
  if (target.href !== stylesheetUrl) target.href = stylesheetUrl;
}
