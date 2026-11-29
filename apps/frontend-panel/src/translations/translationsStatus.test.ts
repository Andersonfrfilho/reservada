// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { TranslationEntity } from './translationsApi';
import { buildLocaleFields, completenessTone, countFilledFields, describeLanguageCount, groupEntities, isLocaleComplete } from './translationsStatus';

function entity(partial: Partial<TranslationEntity> & { title: string }): TranslationEntity {
  return { entityType: 'package', entityKey: partial.title, fields: [], completeLocaleCount: 1, ...partial };
}

const FIELDS: TranslationEntity['fields'] = [
  { path: 'name', label: 'Nome', kind: 'text', source: 'Chalé', translations: { en: 'Chalet', es: '  ' } },
  { path: 'description', label: 'Descrição', kind: 'longText', source: 'Vista', translations: { en: 'View' } },
];

describe('translation status', () => {
  test('counts only filled, non-blank values per locale', () => {
    expect(countFilledFields(FIELDS, 'en')).toBe(2);
    expect(countFilledFields(FIELDS, 'es')).toBe(0);
    expect(isLocaleComplete(FIELDS, 'en')).toBe(true);
    expect(isLocaleComplete([], 'en')).toBe(false);
  });

  test('describes the language count and picks a tone', () => {
    expect(describeLanguageCount(3)).toBe('3 de 4 idiomas');
    expect(completenessTone(4)).toBe('green');
    expect(completenessTone(3)).toBe('amber');
    expect(completenessTone(1)).toBe('gray');
  });

  test('groups by type in the house order, filtering by search (accent-insensitive) and completeness', () => {
    const entities = [
      entity({ title: 'Chalé Vista', entityType: 'package', completeLocaleCount: 4 }),
      entity({ title: 'Feijoada', entityType: 'menu_item', completeLocaleCount: 2 }),
      entity({ title: 'Pergunta', entityType: 'faq', completeLocaleCount: 1 }),
    ];
    expect(groupEntities({ entities, search: '', completeness: 'all' }).map((group) => group.entityType)).toEqual(['package', 'menu_item', 'faq']);
    expect(groupEntities({ entities, search: 'chale', completeness: 'all' })).toHaveLength(1);
    expect(groupEntities({ entities, search: '', completeness: 'complete' }).flatMap((group) => group.entities.map((item) => item.title))).toEqual(['Chalé Vista']);
    expect(groupEntities({ entities, search: '', completeness: 'missing' }).flatMap((group) => group.entities)).toHaveLength(2);
  });

  test('builds the full locale set with the change applied and blanks removed', () => {
    const target = entity({ title: 'x', fields: FIELDS });
    expect(buildLocaleFields(target, 'en', { path: 'description', value: 'Great view' })).toEqual({ name: 'Chalet', description: 'Great view' });
    expect(buildLocaleFields(target, 'en', { path: 'name', value: '' })).toEqual({ description: 'View' });
  });
});
