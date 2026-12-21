// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { SiteSegment } from '../api/types';
import type { Offer } from './offer.types';
import { findSegmentBySlug, offersOfSegment, segmentSlugOf } from './segments';

const segment = (slug: string, packageIds: string[]): SiteSegment => ({ id: slug, slug, title: slug, intro: '', seoTitle: '', seoDescription: '', packageIds, imageUrl: null });
const offer = (id: string, kind: Offer['kind'] = 'event'): Offer => ({ id, kind }) as Offer;

describe('segmentSlugOf', () => {
  test('one-level paths only', () => {
    expect(segmentSlugOf('/casamentos')).toBe('casamentos');
    expect(segmentSlugOf('/casamentos/')).toBe('casamentos');
    expect(segmentSlugOf('/')).toBeUndefined();
    expect(segmentSlugOf('/a/b')).toBeUndefined();
  });
});

describe('findSegmentBySlug', () => {
  const list = [segment('casamentos', []), segment('retiros', [])];
  test('finds by slug, unknown or missing stays undefined', () => {
    expect(findSegmentBySlug(list, 'retiros')?.slug).toBe('retiros');
    expect(findSegmentBySlug(list, 'nada')).toBeUndefined();
    expect(findSegmentBySlug(undefined, 'retiros')).toBeUndefined();
    expect(findSegmentBySlug(list, undefined)).toBeUndefined();
  });
});

describe('offersOfSegment', () => {
  test('keeps the company order, skips missing ids and the restaurant', () => {
    const offers = [offer('a'), offer('b'), offer('r', 'restaurant')];
    expect(offersOfSegment(offers, segment('x', ['b', 'zzz', 'a', 'r'])).map((item) => item.id)).toEqual(['b', 'a']);
  });
});
