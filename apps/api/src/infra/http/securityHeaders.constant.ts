// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};

const META_PIXEL_SOURCES = 'https://connect.facebook.net https://www.facebook.com';
const SENTRY_INGEST_SOURCES = 'https://*.ingest.us.sentry.io';
const GOOGLE_TAG_SOURCES = 'https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com';
// Google Ads conversion pings and remarketing (site only).
const GOOGLE_ADS_SOURCES = 'https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com/pagead/';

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

export const SITE_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `img-src 'self' data: blob: ${META_PIXEL_SOURCES} ${GOOGLE_TAG_SOURCES} ${GOOGLE_ADS_SOURCES}`,
  // Google Fonts only for the Chinese pages (Noto Sans SC is too large to self-host); every other font is served by the site.
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  `script-src 'self' ${META_PIXEL_SOURCES} ${GOOGLE_TAG_SOURCES}`,
  `connect-src 'self' ${META_PIXEL_SOURCES} ${GOOGLE_TAG_SOURCES} ${GOOGLE_ADS_SOURCES} ${SENTRY_INGEST_SOURCES}`,
  "frame-src https://maps.google.com https://www.google.com",
  "worker-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
