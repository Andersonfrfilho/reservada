// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { COMMON_PHOTOS_PER_PAGE, describeUsage, filterPhotos, mergeVisibleOrder, pageCount, pageSlice, usageOf } from './commonPhotosModel';

const photos = [{ id: 'a', altText: 'Piscina ao entardecer' }, { id: 'b', altText: 'Cachoeira' }, { id: 'c', altText: '' }];

describe('filterPhotos', () => {
  test('finds the alt text without caring for case or accents, and empty text keeps all', () => {
    expect(filterPhotos(photos, 'PISCINA').map((photo) => photo.id)).toEqual(['a']);
    expect(filterPhotos(photos, 'cachoéira').map((photo) => photo.id)).toEqual(['b']);
    expect(filterPhotos(photos, '  ')).toHaveLength(3);
    expect(filterPhotos(photos, 'xyz')).toEqual([]);
  });
});

describe('pageSlice', () => {
  const many = Array.from({ length: COMMON_PHOTOS_PER_PAGE * 2 + 1 }, (_, index) => index);
  test('cuts a page and counts pages', () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(many.length)).toBe(3);
    expect(pageSlice(many, 2).items[0]).toBe(COMMON_PHOTOS_PER_PAGE);
    expect(pageSlice(many, 3).items).toEqual([COMMON_PHOTOS_PER_PAGE * 2]);
  });
  test('a page past the end falls back to the last one, and below 1 to the first', () => {
    expect(pageSlice(many, 99).page).toBe(3);
    expect(pageSlice(many, 0).page).toBe(1);
    expect(pageSlice([], 5)).toEqual({ page: 1, items: [] });
  });
});

describe('mergeVisibleOrder', () => {
  test('the new order fills the slots of the visible photos; the others stay put', () => {
    expect(mergeVisibleOrder({ fullIds: ['a', 'b', 'c', 'd', 'e'], visibleOrder: ['d', 'b'] })).toEqual(['a', 'd', 'c', 'b', 'e']);
    expect(mergeVisibleOrder({ fullIds: ['a', 'b', 'c'], visibleOrder: ['c', 'b', 'a'] })).toEqual(['c', 'b', 'a']);
  });
});

describe('usageOf', () => {
  const pack = (name: string, includesCommonPhotos: boolean, commonPhotoIds?: string[]) => ({ name, details: { content: { includesCommonPhotos, ...(commonPhotoIds ? { commonPhotoIds } : {}) } } });
  test('"all" counts every photo, a pick counts only its photos, off counts nothing, removed ids are ignored', () => {
    const usage = usageOf({ photoIds: ['a', 'b', 'c'], packages: [pack('Todos', true), pack('Escolhe', true, ['a', 'gone']), pack('Desligado', false, ['b'])] });
    expect(usage.packagesUsing).toBe(2);
    expect([...usage.countByPhoto]).toEqual([['a', 2], ['b', 1], ['c', 1]]);
  });
  test('describes the count in words', () => {
    expect(describeUsage(0)).toBe('Não usada em nenhum pacote');
    expect(describeUsage(1)).toBe('Usada em 1 pacote');
    expect(describeUsage(3)).toBe('Usada em 3 pacotes');
  });
});
