// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type RuntimeTheme = {
  readonly primaryColor: string | null;
  readonly accentColor: string | null;
  readonly fonts: { readonly headingFamily: string; readonly bodyFamily: string; readonly stylesheetUrl: string | null } | null;
};

const FONTS_LINK_ID = 'tenant-theme-fonts';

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
  if (!document.adoptedStyleSheets.includes(themeSheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, themeSheet];
}

// Runs again on every change; an unset theme removes everything and the product look returns.
export function applyTheme(theme: RuntimeTheme | undefined): void {
  const css = theme ? buildThemeCss(theme) : '';
  applyThemeSheet(css);
  const stylesheetUrl = theme?.fonts?.stylesheetUrl ?? null;
  const link = document.getElementById(FONTS_LINK_ID) as HTMLLinkElement | null;
  if (!stylesheetUrl) { link?.remove(); return; }
  const target = upsertInHead({ id: FONTS_LINK_ID, create: () => Object.assign(document.createElement('link'), { rel: 'stylesheet' }) });
  if (target.href !== stylesheetUrl) target.href = stylesheetUrl;
}
