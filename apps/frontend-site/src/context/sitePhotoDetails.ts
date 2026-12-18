// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CSSProperties } from 'react';

import type { PhotoDetail } from '../api/types';

import { useSite } from './SiteContext';

type SitePhotoDetails = { readonly hero: readonly PhotoDetail[]; readonly gallery: readonly PhotoDetail[]; readonly restaurant: readonly PhotoDetail[]; readonly common?: readonly PhotoDetail[] };

const NO_DETAILS: SitePhotoDetails = { hero: [], gallery: [], restaurant: [], common: [] };

// Alt text and focal point per photo, in the same order as `useSitePhotos`.
export function useSitePhotoDetails(): SitePhotoDetails {
  const state = useSite();
  return state.status === 'ready' ? state.site.photoDetails ?? NO_DETAILS : NO_DETAILS;
}

// Keeps the focal point in view when the photo is cropped to the box (any screen shape).
export function focalPositionStyle(detail: PhotoDetail | undefined): CSSProperties | undefined {
  if (detail === undefined) return undefined;
  const { x, y } = detail.focalPoint;
  return { objectPosition: `${Math.round(x * 1000) / 10}% ${Math.round(y * 1000) / 10}%` };
}
