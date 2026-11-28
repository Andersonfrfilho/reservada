// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure and dependency-free: the API writes it into the first byte of the site, the site reuses it when a theme changes at runtime.
export type RuntimeTheme = {
  readonly primaryColor: string | null;
  readonly accentColor: string | null;
  readonly backgroundColor?: string | null;
  readonly surfaceColor?: string | null;
  readonly inkColor?: string | null;
  readonly lineColor?: string | null;
  readonly onPrimaryColor?: string | null;
  // The night palette: complete (the five main colors), applied only while <html data-color-mode="dark">.
  readonly dark?: PresetColors | null;
  readonly isLogoFollowingTheme?: boolean;
  readonly fonts: { readonly headingFamily: string; readonly bodyFamily: string; readonly stylesheetUrl: string | null } | null;
};

export type PresetColors = Required<Pick<RuntimeTheme, 'primaryColor' | 'accentColor' | 'backgroundColor' | 'surfaceColor' | 'inkColor'>> & Pick<RuntimeTheme, 'lineColor' | 'onPrimaryColor'>;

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
export function readableOnPrimary(colors: { readonly primaryColor?: string | null | undefined; readonly inkColor?: string | null | undefined; readonly backgroundColor?: string | null | undefined }): string {
  const { primaryColor, inkColor, backgroundColor } = colors;
  if (!primaryColor || !inkColor || !backgroundColor) return '#ffffff';
  return ['#ffffff', backgroundColor, inkColor].reduce((best, candidate) => (contrastBetween(candidate, primaryColor) > contrastBetween(best, primaryColor) ? candidate : best));
}

// Dark = the text is lighter than the page; both colors must be set.
export function isDarkPalette(colors: { readonly inkColor?: string | null | undefined; readonly backgroundColor?: string | null | undefined }): boolean {
  return Boolean(colors.inkColor && colors.backgroundColor && luminanceOf(colors.inkColor) > luminanceOf(colors.backgroundColor));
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

function toRule(variables: Record<string, string>): string {
  const declarations = Object.entries(variables).map(([name, value]) => `${name}: ${value}`);
  return declarations.length === 0 ? '' : `:root, :root .showcase { ${declarations.join('; ')}; }`;
}

export const COLOR_MODE_ATTRIBUTE = 'data-color-mode';
const DARK_MODE_SELECTOR = `:root[${COLOR_MODE_ATTRIBUTE}="dark"]`;

// Optional colors fall back to values derived from the palette, so nothing from the saved theme leaks through.
function completeVariables(colors: PresetColors): Record<string, string> {
  return buildThemeVariables({ ...colors, lineColor: colors.lineColor ?? `color-mix(in srgb, ${colors.inkColor} 16%, ${colors.backgroundColor})`, onPrimaryColor: colors.onPrimaryColor ?? readableOnPrimary(colors), fonts: null });
}

export function buildPresetCss(colors: PresetColors): string {
  return toRule(completeVariables(colors));
}

// A palette being tried on staging stands in for the night palette: same selector as the saved one, adopted after it.
export function buildNightPresetCss(colors: PresetColors): string {
  const night = Object.entries(completeVariables(colors)).map(([name, value]) => `${name}: ${value}`).join('; ');
  return `${DARK_MODE_SELECTOR}, ${DARK_MODE_SELECTOR} .showcase { ${night}; }`;
}

// Light rule first, then the night rule: it is more specific, so the attribute alone switches every variable.
export function buildThemeCss(theme: RuntimeTheme): string {
  const light = toRule(buildThemeVariables(theme));
  if (!theme.dark) return light;
  const night = Object.entries(completeVariables(theme.dark)).map(([name, value]) => `${name}: ${value}`).join('; ');
  return `${light}${light === '' ? '' : '\n'}${DARK_MODE_SELECTOR}, ${DARK_MODE_SELECTOR} .showcase { ${night}; }`;
}
