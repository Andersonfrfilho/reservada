// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  // `payment`: Apple Pay and Google Pay run the Payment Request API inside Stripe's frame; blocked anywhere else.
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};

const META_PIXEL_SOURCES = 'https://connect.facebook.net https://www.facebook.com';
const SENTRY_INGEST_SOURCES = 'https://*.ingest.us.sentry.io';
const GOOGLE_TAG_SOURCES = 'https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com';
// Google Ads conversion pings and remarketing (site only).
const GOOGLE_ADS_SOURCES = 'https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com/pagead/';

// The live preview frames the site, which lives on its own host when the panel is a separate service.
export function buildPanelContentSecurityPolicy(params: { readonly frameOrigins?: readonly string[] } = {}): string {
  const frameOrigins = (params.frameOrigins ?? []).map((origin) => new URL(origin).origin);
  if (frameOrigins.length === 0) return PANEL_CONTENT_SECURITY_POLICY;
  return `${PANEL_CONTENT_SECURITY_POLICY}; frame-src 'self' ${frameOrigins.join(' ')}`;
}

export const PANEL_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self'",
  "font-src 'self'",
  "script-src 'self'",
  `connect-src 'self' blob: ${SENTRY_INGEST_SOURCES}`,
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

// The panel on its own host (painel.<zone>) frames the site for the live preview: only that origin is added, never a wildcard.
// Browsers ignore X-Frame-Options when frame-ancestors is present, so the DENY in SECURITY_HEADERS stays for old ones.
export function buildSiteContentSecurityPolicy(params: { readonly panelOrigin?: string | undefined } = {}): string {
  const panelOrigin = params.panelOrigin === undefined ? undefined : new URL(params.panelOrigin).origin;
  const frameAncestors = panelOrigin === undefined ? "frame-ancestors 'self'" : `frame-ancestors 'self' ${panelOrigin}`;
  return SITE_CONTENT_SECURITY_POLICY.replace("frame-ancestors 'self'", frameAncestors);
}

const TURNSTILE_SOURCES = 'https://challenges.cloudflare.com';
// Stripe.js and its Payment Element (card, Apple Pay, Google Pay): loaded only on a page with a Stripe charge to pay; the card fields live in these frames.
const STRIPE_SCRIPT_SOURCES = 'https://js.stripe.com https://*.js.stripe.com';
const STRIPE_FRAME_SOURCES = 'https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com';
const STRIPE_CONNECT_SOURCES = 'https://api.stripe.com';

export const SITE_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `img-src 'self' data: blob: ${META_PIXEL_SOURCES} ${GOOGLE_TAG_SOURCES} ${GOOGLE_ADS_SOURCES}`,
  // Google Fonts only for the Chinese pages (Noto Sans SC is too large to self-host); every other font is served by the site.
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  // Cloudflare Turnstile (optional captcha on the booking form): its script and its iframe.
  `script-src 'self' ${META_PIXEL_SOURCES} ${GOOGLE_TAG_SOURCES} ${TURNSTILE_SOURCES} ${STRIPE_SCRIPT_SOURCES}`,
  `connect-src 'self' ${META_PIXEL_SOURCES} ${GOOGLE_TAG_SOURCES} ${GOOGLE_ADS_SOURCES} ${SENTRY_INGEST_SOURCES} ${STRIPE_CONNECT_SOURCES}`,
  `frame-src https://maps.google.com https://www.google.com ${TURNSTILE_SOURCES} ${STRIPE_FRAME_SOURCES}`,
  "worker-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
