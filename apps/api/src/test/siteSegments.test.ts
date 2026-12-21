// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { siteSettingsSchema } from '@/modules/tenants/tenants.routes';
import { indexableSegmentSlugs, reconcileSegmentPackages, siteSegmentsSchema } from '@/modules/tenants/shared/siteSegments';
import { TRANSLATABLE_FIELDS } from '@/shared/i18n/translatableFields';

const ID = '7b0f1c9e-0000-4000-8000-000000000001';
const segment = (overrides: Record<string, unknown> = {}) => ({ id: ID, slug: 'casamentos', isEnabled: true, title: 'Casamentos', ...overrides });

describe('site segments schema', () => {
  test('accepts a valid segment and fills defaults', () => {
    const [parsed] = siteSegmentsSchema.parse([segment()]);
    expect(parsed).toMatchObject({ slug: 'casamentos', intro: '', packageIds: [] });
  });

  test.each(['produtos', 'detalhe', 'cardapio', 'nossa-historia', 'novidades', 'conta', 'painel', 'links', 'pagar', 'privacidade', 'termos', 'exclusao-de-dados', 'nao-receber', 'reservas', 'icons', 'en', 'es', 'zh', 'v1'])('rejects reserved slug %s', (slug) => {
    expect(siteSegmentsSchema.safeParse([segment({ slug })]).success).toBe(false);
  });

  test.each(['a', 'Casamentos', 'com espaço', '-casa', 'casa-', 'ç', 'a'.repeat(41)])('rejects malformed slug %s', (slug) => {
    expect(siteSegmentsSchema.safeParse([segment({ slug })]).success).toBe(false);
  });

  test('rejects a duplicated slug and over-long texts', () => {
    expect(siteSegmentsSchema.safeParse([segment(), segment({ id: '7b0f1c9e-0000-4000-8000-000000000002' })]).success).toBe(false);
    expect(siteSegmentsSchema.safeParse([segment({ seoTitle: 'x'.repeat(71) })]).success).toBe(false);
    expect(siteSegmentsSchema.safeParse([segment({ seoDescription: 'x'.repeat(161) })]).success).toBe(false);
    expect(siteSegmentsSchema.safeParse([segment({ packageIds: Array.from({ length: 31 }, (_unused, index) => `p${index}`) })]).success).toBe(false);
  });

  test('site settings accept segments (also what the company pack validates)', () => {
    const parsed = siteSettingsSchema.shape.segments.safeParse([segment()]);
    expect(parsed.success).toBe(true);
  });

  test('imageId null means no photo and is normalized to absent; a bad id is still refused', () => {
    const parsed = siteSettingsSchema.shape.segments.safeParse([{ ...segment(), imageId: null }]);
    expect(parsed.success).toBe(true);
    expect(parsed.success && 'imageId' in (parsed.data?.[0] ?? {})).toBe(false);
    expect(siteSettingsSchema.shape.segments.safeParse([{ ...segment(), imageId: 'not-a-uuid' }]).success).toBe(false);
  });

  test('segment texts are translatable per segment id, never by list position', () => {
    expect(TRANSLATABLE_FIELDS.segment.map((field) => field.path)).toEqual(['title', 'intro', 'seoTitle', 'seoDescription']);
    expect(TRANSLATABLE_FIELDS.site.some((field) => field.path.startsWith('segments.'))).toBe(false);
  });

  test('reconcile drops stored ids that vanished, refuses new unknown ones', () => {
    const base = { ...segment(), intro: '', seoTitle: '', seoDescription: '' };
    const companyPackageIds = new Set(['a']);
    const stored = [{ ...base, packageIds: ['a', 'gone'] }];
    expect(reconcileSegmentPackages({ segments: [{ ...base, packageIds: ['a', 'gone'] }], stored, companyPackageIds })[0]?.packageIds).toEqual(['a']);
    expect(() => reconcileSegmentPackages({ segments: [{ ...base, packageIds: ['a', 'new-unknown'] }], stored, companyPackageIds })).toThrow();
    expect(() => reconcileSegmentPackages({ segments: [{ ...base, packageIds: ['gone'] }], stored: undefined, companyPackageIds })).toThrow();
  });

  test('indexable segments are on and list an active package', () => {
    const base = { ...segment(), intro: '', seoTitle: '', seoDescription: '' };
    const segments = [{ ...base, slug: 'ok', packageIds: ['a'] }, { ...base, slug: 'off', isEnabled: false, packageIds: ['a'] }, { ...base, slug: 'empty', packageIds: ['paused'] }];
    expect(indexableSegmentSlugs({ segments, activePackageIds: new Set(['a']) })).toEqual(['ok']);
  });
});
