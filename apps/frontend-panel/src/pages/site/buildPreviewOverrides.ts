// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSettings } from '@/api/types';

import { toLocationInput, validateLocationDraft, type LocationDraft } from './LocationEditor';

export const PREVIEW_SOURCE = 'reservada-panel-preview';
export const PREVIEW_READY_SOURCE = 'reservada-site-preview';

export type PreviewPayload = { readonly source: typeof PREVIEW_SOURCE; readonly overrides: Record<string, unknown>; readonly focus: string | undefined };

function buildRouteUrl(draft: LocationDraft): string {
  const { latitude, longitude, mapsUrl } = toLocationInput(draft);
  if (latitude !== null && longitude !== null) return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
  return mapsUrl;
}

// Only the presentation fields the site may override; nothing here is saved.
export function buildPreviewPayload(settings: SiteSettings, locationDraft: LocationDraft, focus: string | undefined): PreviewPayload {
  const { announcement } = settings;
  const isLocationValid = Object.keys(validateLocationDraft(locationDraft)).length === 0;
  const { latitude, longitude } = toLocationInput(locationDraft);
  const routeUrl = isLocationValid ? buildRouteUrl(locationDraft) : '';
  const socialLinks = Object.fromEntries(Object.entries(settings.socialLinks).filter(([, value]) => value));
  return {
    source: PREVIEW_SOURCE,
    focus,
    overrides: {
      tagline: settings.tagline ?? '',
      cityLabel: settings.cityLabel ?? '',
      regionLabel: settings.regionLabel ?? '',
      heroHighlights: (settings.heroHighlights ?? []).filter((entry) => entry.label.trim() !== '').map((entry) => (entry.icon ? { label: entry.label, icon: entry.icon } : { label: entry.label })),
      socialLinks,
      announcement: announcement.isEnabled ? { ...announcement, startsOn: announcement.startsOn ?? '', endsOn: announcement.endsOn ?? '' } : null,
      location: routeUrl === '' ? null : { latitude: Number.isNaN(latitude) ? null : latitude, longitude: Number.isNaN(longitude) ? null : longitude, routeUrl },
    },
  };
}
