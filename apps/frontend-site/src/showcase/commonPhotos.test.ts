// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { ShowcasePackage } from '../api/types';
import { buildOffers } from './buildOffers';

const NO_RULES = { startWeekdays: [], nights: null, eventDays: null, checkInTime: null, checkOutTime: null, eventStartTime: null, eventEndTime: null, minGuests: null, maxGuests: null, parkingSpots: null };
const RESTAURANT = { title: '', headline: '', summary: '', hours: [], highlights: [], amenities: [], openToVisitors: false };
const COMMON = ['/media/c1', '/media/c2', '/media/own-2'];

function packWith(includesCommonPhotos: boolean, commonPhotoIds?: readonly string[]): ShowcasePackage {
  return {
    id: 'room', category: 'lodging', name: 'Quarto Azul', description: '', priceCents: 30_000, priceNote: 'por noite', includes: '', capacity: '2 pessoas',
    notes: '', amenities: '', photoUrl: '/media/cover',
    details: {
      booking: NO_RULES,
      pricing: { mode: 'fixed', weekdayPrices: [], profiles: [] },
      content: { amenities: [], highlights: [], inclusions: [], notes: [], gallery: ['/media/own-1', '/media/own-2'], tagLabel: '', includesCommonPhotos, ...(commonPhotoIds ? { commonPhotoIds } : {}) },
    },
    holdsCheckoutDay: false,
  } as ShowcasePackage;
}

function sourcesOf(params: { readonly includesCommonPhotos: boolean; readonly commonPhotos?: readonly string[] }): string[] {
  const offers = buildOffers({ data: { packages: [packWith(params.includesCommonPhotos)], menu: { sections: [] } }, restaurant: RESTAURANT, sitePhotos: [], ...(params.commonPhotos ? { commonPhotos: params.commonPhotos } : {}) });
  return (offers.all.find((offer) => offer.id === 'room')?.photos ?? []).map((photo) => photo.src);
}

describe('common photos on the package gallery', () => {
  test('are off by default: the flag off or no common photos leaves the own photos only', () => {
    expect(sourcesOf({ includesCommonPhotos: false, commonPhotos: COMMON })).toEqual(['/media/cover', '/media/own-1', '/media/own-2']);
    expect(sourcesOf({ includesCommonPhotos: true })).toEqual(['/media/cover', '/media/own-1', '/media/own-2']);
  });

  test('follow the own photos when the flag is on, and a repeated URL shows once', () => {
    expect(sourcesOf({ includesCommonPhotos: true, commonPhotos: COMMON })).toEqual(['/media/cover', '/media/own-1', '/media/own-2', '/media/c1', '/media/c2']);
  });

  test('uses the alt text the owner wrote for a common photo and falls back to the generic one when it is empty', () => {
    const offers = buildOffers({
      data: { packages: [packWith(true)], menu: { sections: [] } }, restaurant: RESTAURANT, sitePhotos: [],
      commonPhotos: ['/media/c1', '/media/c2'], commonAlts: ['Piscina ao entardecer', '  '],
    });
    const photos = offers.lodging[0]?.photos ?? [];
    const written = photos.find((photo) => photo.src === '/media/c1');
    const blank = photos.find((photo) => photo.src === '/media/c2');

    expect(written?.alt).toBe('Piscina ao entardecer');
    expect(blank?.alt).toContain('Quarto Azul');
  });

  test('a package that picked photos gets only those, in the order of the library; ids that no longer exist are ignored', () => {
    const offers = buildOffers({
      data: { packages: [packWith(true, ['id-3', 'id-1', 'removed'])], menu: { sections: [] } }, restaurant: RESTAURANT, sitePhotos: [],
      commonPhotos: ['/media/c1', '/media/c2', '/media/c3'], commonIds: ['id-1', 'id-2', 'id-3'],
    });
    expect((offers.all.find((offer) => offer.id === 'room')?.photos ?? []).map((photo) => photo.src)).toEqual(['/media/cover', '/media/own-1', '/media/own-2', '/media/c1', '/media/c3']);
  });

  test('picking photos never turns the flag on', () => {
    const offers = buildOffers({
      data: { packages: [packWith(false, ['id-1'])], menu: { sections: [] } }, restaurant: RESTAURANT, sitePhotos: [],
      commonPhotos: ['/media/c1'], commonIds: ['id-1'],
    });
    expect((offers.all.find((offer) => offer.id === 'room')?.photos ?? []).map((photo) => photo.src)).toEqual(['/media/cover', '/media/own-1', '/media/own-2']);
  });
});
