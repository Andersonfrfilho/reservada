// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type RuntimeTheme = {
  readonly primaryColor: string | null;
  readonly accentColor: string | null;
  readonly backgroundColor?: string | null;
  readonly surfaceColor?: string | null;
  readonly inkColor?: string | null;
  readonly lineColor?: string | null;
  readonly onPrimaryColor?: string | null;
  readonly fonts: { readonly headingFamily: string; readonly bodyFamily: string; readonly stylesheetUrl: string | null } | null;
};

const FONTS_LINK_ID = 'tenant-theme-fonts';

function luminanceOf(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastBetween(first: string, second: string): number {
  const [lighter = 0, darker = 0] = [luminanceOf(first), luminanceOf(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

// A palette being tried may not say what sits on its primary: white when it reads, otherwise the page or ink color that does.
function readableOnPrimary(colors: { readonly primaryColor: string | null; readonly inkColor: string | null; readonly backgroundColor: string | null }): string {
  const { primaryColor, inkColor, backgroundColor } = colors;
  if (!primaryColor || !inkColor || !backgroundColor) return '#ffffff';
  return ['#ffffff', backgroundColor, inkColor].reduce((best, candidate) => (contrastBetween(candidate, primaryColor) > contrastBetween(best, primaryColor) ? candidate : best));
}

// Dark = the text is lighter than the page; both colors must be set.
function isDarkPalette(colors: { readonly inkColor?: string | null | undefined; readonly backgroundColor?: string | null | undefined }): boolean {
  return Boolean(colors.inkColor && colors.backgroundColor && luminanceOf(colors.inkColor) > luminanceOf(colors.backgroundColor));
}

let isSavedThemeDark = false;
let isOverlayDark: boolean | undefined;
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

// The company primary is the product's --teal-dark (buttons, links); the accent is --peach. The rest is derived, never a new hex.
export function buildThemeVariables(theme: RuntimeTheme): Record<string, string> {
  const variables: Record<string, string> = {};
  const { primaryColor, accentColor, backgroundColor, surfaceColor, inkColor, lineColor, onPrimaryColor, fonts } = theme;
  if (primaryColor) {
    variables['--teal-dark'] = primaryColor;
    variables['--teal'] = `color-mix(in srgb, ${primaryColor} 78%, white)`;
    variables['--teal-deep'] = `color-mix(in srgb, ${primaryColor} 70%, black)`;
    variables['--teal-tint'] = `color-mix(in srgb, ${primaryColor} 12%, white)`;
  }
  if (accentColor) {
    variables['--peach'] = accentColor;
    variables['--peach-deep'] = `color-mix(in srgb, ${accentColor} 88%, black)`;
    variables['--cream'] = `color-mix(in srgb, ${accentColor} 28%, white)`;
  }
  if (backgroundColor) variables['--cream'] = backgroundColor;
  if (surfaceColor) variables['--surface'] = surfaceColor;
  // Light text for the places that sit on a dark photo or band: the accent tint on a light page, the ink itself on a dark one.
  if (isDarkPalette({ inkColor, backgroundColor }) && inkColor && backgroundColor) {
    variables['--accent-text'] = inkColor;
    variables['--on-light'] = backgroundColor;
    variables['--on-peach'] = inkColor;
    variables['--on-deep'] = backgroundColor;
    variables['--section-accent'] = onPrimaryColor ?? '#ffffff';
    variables['--amber-text'] = '#f3b13f';
    // The dark shade is also text and a hover fill; on a dark page it turns lighter and the tint blends into the background instead of glaring.
    if (primaryColor) {
      variables['--teal-deep'] = `color-mix(in srgb, ${primaryColor} 80%, white)`;
      variables['--teal-tint'] = `color-mix(in srgb, ${primaryColor} 12%, ${backgroundColor})`;
    }
  }
  if (inkColor) {
    variables['--ink'] = inkColor;
    variables['--ink-soft'] = `color-mix(in srgb, ${inkColor} 78%, ${backgroundColor ?? 'white'})`;
  }
  if (lineColor) variables['--line'] = lineColor;
  if (onPrimaryColor) variables['--on-primary'] = onPrimaryColor;
  if (fonts) {
    variables['--font-heading'] = fonts.headingFamily;
    variables['--font-body'] = fonts.bodyFamily;
  }
  return variables;
}

function buildThemeCss(theme: RuntimeTheme): string {
  const declarations = Object.entries(buildThemeVariables(theme)).map(([name, value]) => `${name}: ${value}`);
  return declarations.length === 0 ? '' : `:root, :root .showcase { ${declarations.join('; ')}; }`;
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
const presetSheet = new CSSStyleSheet();

export type PresetColors = Required<Pick<RuntimeTheme, 'primaryColor' | 'accentColor' | 'backgroundColor' | 'surfaceColor' | 'inkColor'>> & Pick<RuntimeTheme, 'lineColor' | 'onPrimaryColor'>;

// Optional colors fall back to values derived from the palette, so nothing from the saved theme leaks through.
export function applyPresetOverlay(colors: PresetColors | undefined): void {
  const variables = colors
    ? buildThemeVariables({ ...colors, lineColor: colors.lineColor ?? `color-mix(in srgb, ${colors.inkColor} 16%, ${colors.backgroundColor})`, onPrimaryColor: colors.onPrimaryColor ?? readableOnPrimary(colors), fonts: null })
    : {};
  const declarations = Object.entries(variables).map(([name, value]) => `${name}: ${value}`);
  isOverlayDark = colors ? isDarkPalette(colors) : undefined;
  publishScheme();
  presetSheet.replaceSync(declarations.length === 0 ? '' : `:root, :root .showcase { ${declarations.join('; ')}; }`);
  orderThemeSheets();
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
