// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSegment } from '../api/types';
import type { Offer } from './offer.types';

// The one-level path (`/slug`) of the current address, or undefined for the landing and for deeper paths.
export function segmentSlugOf(pathname: string): string | undefined {
  const parts = pathname.split('/').filter((part) => part !== '');
  return parts.length === 1 ? parts[0] : undefined;
}

// The enabled segment that owns this slug (the API only sends enabled ones, so an unknown slug stays a normal page).
export function findSegmentBySlug(segments: readonly SiteSegment[] | undefined, slug: string | undefined): SiteSegment | undefined {
  if (slug === undefined) return undefined;
  return (segments ?? []).find((segment) => segment.slug === slug);
}

// Offers of the segment, in the order the company listed them; ids that no longer exist are skipped.
export function offersOfSegment(offers: readonly Offer[], segment: SiteSegment): Offer[] {
  return segment.packageIds.flatMap((id) => offers.filter((offer) => offer.id === id && offer.kind !== 'restaurant'));
}
