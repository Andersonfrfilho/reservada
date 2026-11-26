// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Announcement, SiteHeroHighlight, SiteLocation, SocialLinks } from '../api/types';

export const PREVIEW_SOURCE = 'reservada-panel-preview';
export const PREVIEW_READY_SOURCE = 'reservada-site-preview';

export type PreviewOverrides = {
  readonly tagline?: string;
  readonly cityLabel?: string;
  readonly regionLabel?: string;
  readonly heroHighlights?: readonly SiteHeroHighlight[];
  readonly socialLinks?: SocialLinks;
  readonly announcement?: Announcement | null;
  readonly location?: SiteLocation | null;
};

export type PreviewMessage = { readonly overrides: PreviewOverrides; readonly focus: string | undefined };

const OVERRIDE_KEYS = ['tagline', 'cityLabel', 'regionLabel', 'heroHighlights', 'socialLinks', 'announcement', 'location'] as const;
const ANNOUNCEMENT_TEXT_KEYS = ['title', 'message', 'discountText', 'conditions', 'buttonLabel', 'buttonUrl', 'startsOn', 'endsOn'] as const;
const SOCIAL_KEYS = ['instagram', 'facebook', 'tiktok', 'youtube', 'x', 'linkedin', 'whatsapp'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHighlight(value: unknown): value is SiteHeroHighlight {
  return isRecord(value) && typeof value.label === 'string' && (value.icon === undefined || typeof value.icon === 'string');
}

function isAnnouncement(value: unknown): value is Announcement {
  return isRecord(value) && ANNOUNCEMENT_TEXT_KEYS.every((key) => typeof value[key] === 'string');
}

function isSocialLinks(value: unknown): value is SocialLinks {
  return isRecord(value) && Object.keys(value).every((key) => (SOCIAL_KEYS as readonly string[]).includes(key) && typeof value[key] === 'string');
}

function isNullableNumber(value: unknown): boolean {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function isLocation(value: unknown): value is SiteLocation {
  return isRecord(value) && isNullableNumber(value.latitude) && isNullableNumber(value.longitude) && typeof value.routeUrl === 'string';
}

const GUARDS: Record<(typeof OVERRIDE_KEYS)[number], (value: unknown) => boolean> = {
  tagline: (value) => typeof value === 'string',
  cityLabel: (value) => typeof value === 'string',
  regionLabel: (value) => typeof value === 'string',
  heroHighlights: (value) => Array.isArray(value) && value.every(isHighlight),
  socialLinks: isSocialLinks,
  announcement: (value) => value === null || isAnnouncement(value),
  location: (value) => value === null || isLocation(value),
};

// Presentation fields only; anything else in the message is dropped, and a malformed field rejects the whole message.
export function parsePreviewMessage(data: unknown): PreviewMessage | undefined {
  if (!isRecord(data) || data.source !== PREVIEW_SOURCE || !isRecord(data.overrides)) return undefined;
  const overrides: Record<string, unknown> = {};
  for (const key of OVERRIDE_KEYS) {
    const value = data.overrides[key];
    if (value === undefined) continue;
    if (!GUARDS[key](value)) return undefined;
    overrides[key] = value;
  }
  const focus = typeof data.focus === 'string' ? data.focus : undefined;
  return { overrides: overrides as PreviewOverrides, focus };
}
