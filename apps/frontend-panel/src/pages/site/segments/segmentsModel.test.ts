// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { RESERVED_SEGMENT_SLUGS as API_RESERVED_SEGMENT_SLUGS } from '../../../../../api/src/shared/site/segmentSlugs';
import { moveSegment, newSegment, orphanPackageIds, segmentFieldFromDetails, seoHint, slugFromTitle, slugProblem, validateSegments } from './segmentsModel';

describe('slugProblem', () => {
  test('accepts valid slugs', () => {
    for (const slug of ['casamentos', 'ab', 'dia-das-maes-2027']) expect(slugProblem(slug)).toBeUndefined();
  });
  test('refuses format problems', () => {
    for (const slug of ['', 'a', 'Casamentos', '-casa', 'casa-', 'casa_x', 'a'.repeat(41), 'ação']) expect(slugProblem(slug)).toBeDefined();
  });
  test('refuses reserved addresses', () => {
    for (const slug of ['produtos', 'painel', 'en', 'v1', 'novidades']) expect(slugProblem(slug)).toContain('já é usado');
  });
});

describe('slugFromTitle', () => {
  test('strips accents and punctuation', () => expect(slugFromTitle('Dia das Mães & Cia!')).toBe('dia-das-maes-cia'));
  test('limits to 40 without trailing hyphen', () => expect(slugFromTitle('a'.repeat(39) + ' bbb').endsWith('-')).toBe(false));
});

describe('moveSegment', () => {
  const [one, two, three] = [newSegment(), newSegment(), newSegment()] as const;
  test('moves up and down', () => {
    expect(moveSegment([one, two, three], 1, -1)).toEqual([two, one, three]);
    expect(moveSegment([one, two, three], 1, 1)).toEqual([one, three, two]);
  });
  test('keeps the list at the edges', () => {
    expect(moveSegment([one, two], 0, -1)).toEqual([one, two]);
    expect(moveSegment([one, two], 1, 1)).toEqual([one, two]);
  });
});

describe('validateSegments', () => {
  test('flags slug, duplicate and empty title by index', () => {
    const a = { ...newSegment(), slug: 'festas', title: 'Festas' };
    const b = { ...newSegment(), slug: 'festas', title: '' };
    const errors = validateSegments([a, b]);
    expect(errors['segments.0.slug']).toBeUndefined();
    expect(errors['segments.1.slug']).toContain('já está em uso');
    expect(errors['segments.1.title']).toBeDefined();
  });
  test('the live check (blur/typing) is this same function: reserved and duplicate share the save messages', () => {
    const reserved = validateSegments([{ ...newSegment(), slug: 'produtos', title: 'x' }]);
    expect(reserved['segments.0.slug']).toBe(slugProblem('produtos'));
  });
});

describe('segmentFieldFromDetails', () => {
  test('maps details.field', () => {
    expect(segmentFieldFromDetails({ field: 'segments.2.packageIds' }, 'x')).toEqual({ 'segments.2.packageIds': 'x' });
  });
  test('maps schema issues and ignores other paths', () => {
    expect(segmentFieldFromDetails([{ path: 'segments.0.slug', message: 'm' }, { path: 'tagline', message: 'n' }], 'x')).toEqual({ 'segments.0.slug': 'm' });
  });
  test('ignores unknown shapes', () => expect(segmentFieldFromDetails(undefined, 'x')).toEqual({}));
});

describe('seoHint', () => {
  test('tones by length', () => {
    expect(seoHint('title', 0).tone).toBe('empty');
    expect(seoHint('title', 10).tone).toBe('short');
    expect(seoHint('title', 50).tone).toBe('good');
    expect(seoHint('description', 160).tone).toBe('long');
  });
});

describe('orphanPackageIds', () => {
  test('lists the ids the catalog no longer has', () => {
    const segment = { ...newSegment(), packageIds: ['a', 'gone', 'b'] };
    expect(orphanPackageIds(segment, new Set(['a', 'b']))).toEqual(['gone']);
  });
});

describe('reserved slugs', () => {
  test('the panel refuses every address the API refuses (one shared module)', () => {
    for (const slug of API_RESERVED_SEGMENT_SLUGS) expect(slugProblem(slug)).toContain('já é usado');
    for (const slug of ['reservas', 'icons']) expect(slugProblem(slug)).toContain('já é usado');
  });
});
