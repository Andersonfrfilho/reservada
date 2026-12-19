// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { TranslationEntity, TranslationEntityType, TranslationField, TranslationLocale, TranslationValue } from './translationsApi';

export const TRANSLATION_LOCALES: readonly { readonly id: TranslationLocale; readonly label: string; readonly name: string }[] = [
  { id: 'en', label: 'EN', name: 'Inglês' },
  { id: 'es', label: 'ES', name: 'Espanhol' },
  { id: 'zh-CN', label: '中文', name: 'Chinês' },
];

export const TOTAL_LANGUAGE_COUNT = TRANSLATION_LOCALES.length + 1;

export const ENTITY_GROUPS: readonly { readonly entityType: TranslationEntityType; readonly label: string }[] = [
  { entityType: 'site', label: 'Textos do site' },
  { entityType: 'package', label: 'Pacotes' },
  { entityType: 'menu_section', label: 'Seções do cardápio' },
  { entityType: 'menu_item', label: 'Pratos' },
  { entityType: 'addon', label: 'Opcionais' },
  { entityType: 'faq', label: 'FAQ (usada pelo robô)' },
  { entityType: 'segment', label: 'Segmentos' },
  { entityType: 'season', label: 'Temporadas' },
];

export type CompletenessFilter = 'all' | 'complete' | 'missing';
export type EntityGroup = { readonly entityType: TranslationEntityType; readonly label: string; readonly entities: readonly TranslationEntity[] };

export function isFilledValue(value: TranslationValue | undefined): boolean {
  if (value === undefined) return false;
  return typeof value === 'string' ? value.trim() !== '' : value.some((item) => item.trim() !== '');
}

export function countFilledFields(fields: readonly TranslationField[], locale: TranslationLocale): number {
  return fields.filter((field) => isFilledValue(field.translations[locale])).length;
}

export function isLocaleComplete(fields: readonly TranslationField[], locale: TranslationLocale): boolean {
  return fields.length > 0 && countFilledFields(fields, locale) === fields.length;
}

export function isEntityComplete(entity: TranslationEntity): boolean {
  return entity.completeLocaleCount >= TOTAL_LANGUAGE_COUNT;
}

export function describeLanguageCount(completeLocaleCount: number): string {
  return `${completeLocaleCount} de ${TOTAL_LANGUAGE_COUNT} idiomas`;
}

export function completenessTone(completeLocaleCount: number): 'green' | 'amber' | 'gray' {
  if (completeLocaleCount >= TOTAL_LANGUAGE_COUNT) return 'green';
  return completeLocaleCount <= 1 ? 'gray' : 'amber';
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function matchesSearch(entity: TranslationEntity, term: string): boolean {
  if (term === '') return true;
  const haystack = [entity.title, ...entity.fields.map((field) => field.label)].join(' ');
  return normalize(haystack).includes(term);
}

type GroupParams = { readonly entities: readonly TranslationEntity[]; readonly search: string; readonly completeness: CompletenessFilter };

export function groupEntities({ entities, search, completeness }: GroupParams): EntityGroup[] {
  const term = normalize(search.trim());
  const visible = entities.filter((entity) => matchesSearch(entity, term)
    && (completeness === 'all' || (completeness === 'complete') === isEntityComplete(entity)));
  return ENTITY_GROUPS
    .map((group) => ({ ...group, entities: visible.filter((entity) => entity.entityType === group.entityType) }))
    .filter((group) => group.entities.length > 0);
}

export function buildLocaleFields(entity: TranslationEntity, locale: TranslationLocale, change: { readonly path: string; readonly value: TranslationValue }): Record<string, TranslationValue> {
  const fields: Record<string, TranslationValue> = {};
  for (const field of entity.fields) {
    const value = field.path === change.path ? change.value : field.translations[locale];
    if (value !== undefined && isFilledValue(value)) fields[field.path] = value;
  }
  return fields;
}
