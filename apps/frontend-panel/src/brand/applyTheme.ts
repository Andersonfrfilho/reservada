// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type RuntimeTheme = {
  readonly primaryColor: string | null;
  readonly accentColor: string | null;
  readonly fonts: { readonly headingFamily: string; readonly bodyFamily: string } | null;
};

// The company primary is the product's --teal-dark (buttons, links); the accent is --peach. The rest is derived, never a new hex.
export function buildThemeVariables(theme: RuntimeTheme): Record<string, string> {
  const variables: Record<string, string> = {};
  const { primaryColor, accentColor, fonts } = theme;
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

// A constructed stylesheet is not an inline <style>, so the page's `style-src` (no 'unsafe-inline') lets it through.
const themeSheet = new CSSStyleSheet();

function applyThemeSheet(css: string): void {
  themeSheet.replaceSync(css);
  if (!document.adoptedStyleSheets.includes(themeSheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, themeSheet];
}

// Runs again on every change; an unset theme removes everything and the product look returns.
export function applyTheme(theme: RuntimeTheme | undefined): void {
  const css = theme ? buildThemeCss(theme) : '';
  applyThemeSheet(css);
}
