// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const CERTIFICATE_EXPIRING_DAYS = 30;
// Days before expiry at which the owner is told (0 = expired); each fires once per certificate.
export const CERTIFICATE_NOTIFICATION_MILESTONES = [30, 7, 1, 0] as const;
export const MAXIMUM_CERTIFICATE_BYTES = 128 * 1024;
export const CERTIFICATE_PFX_AAD_PREFIX = 'company-certificate:pfx:v1:';
export const CERTIFICATE_PASSWORD_AAD_PREFIX = 'company-certificate:password:v1:';

// Colors the panel and site read at runtime. Text on the primary is white; text on the accent is the product ink.
export const MINIMUM_TEXT_CONTRAST = 4.5;
export const THEME_TEXT_ON_PRIMARY = '#ffffff';
export const THEME_TEXT_ON_ACCENT = '#12302f';

export type FontPair = {
  readonly id: string;
  readonly label: string;
  readonly headingFamily: string;
  readonly bodyFamily: string;
};

// The first pair is the product look: choosing it removes the override instead of storing it.
export const DEFAULT_FONT_PAIR_ID = 'space-grotesk';

export const FONT_PAIRS: readonly FontPair[] = [
  { id: DEFAULT_FONT_PAIR_ID, label: 'Space Grotesk (atual)', headingFamily: "'Space Grotesk', 'Space Grotesk Fallback', system-ui, sans-serif", bodyFamily: "'Space Grotesk', 'Space Grotesk Fallback', system-ui, sans-serif" },
  { id: 'fraunces-space-grotesk', label: 'Fraunces + Space Grotesk', headingFamily: "Fraunces, 'Fraunces Fallback', Georgia, serif", bodyFamily: "'Space Grotesk', 'Space Grotesk Fallback', system-ui, sans-serif" },
  { id: 'playfair-nunito-sans', label: 'Playfair Display + Nunito Sans', headingFamily: "'Playfair Display', 'Playfair Display Fallback', Georgia, serif", bodyFamily: "'Nunito Sans', 'Nunito Sans Fallback', system-ui, sans-serif" },
  { id: 'dm-serif-manrope', label: 'DM Serif Display + Manrope', headingFamily: "'DM Serif Display', 'DM Serif Display Fallback', Georgia, serif", bodyFamily: "Manrope, 'Manrope Fallback', system-ui, sans-serif" },
];
