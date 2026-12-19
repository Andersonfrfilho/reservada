// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from '@/api/http';

export type TranslationLocale = 'en' | 'es' | 'zh-CN';
export type TranslationEntityType = 'site' | 'package' | 'menu_item' | 'menu_section' | 'addon' | 'faq' | 'season' | 'segment';
export type TranslationFieldKind = 'text' | 'longText' | 'markdown' | 'list';
export type TranslationValue = string | string[];

export type TranslationField = {
  path: string;
  label: string;
  kind: TranslationFieldKind;
  source: TranslationValue;
  translations: Partial<Record<TranslationLocale, TranslationValue>>;
};

export type TranslationEntity = {
  entityType: TranslationEntityType;
  entityKey: string;
  title: string;
  fields: TranslationField[];
  completeLocaleCount: number;
};

export type TranslationsEditor = {
  locales: TranslationLocale[];
  entityTypes: TranslationEntityType[];
  isAutoTranslateAvailable: boolean;
  entities: TranslationEntity[];
};

export type EntityReference = { readonly entityType: TranslationEntityType; readonly entityKey: string };

function entityPath({ entityType, entityKey }: EntityReference): string {
  return `/translations/${entityType}/${encodeURIComponent(entityKey)}`;
}

export function getTranslationsEditor(): Promise<TranslationsEditor> { return request('/translations'); }

export type SaveTranslationParams = EntityReference & { readonly locale: TranslationLocale; readonly fields: Record<string, TranslationValue> };

export function saveEntityTranslation({ locale, fields, ...reference }: SaveTranslationParams): Promise<TranslationEntity> {
  return request(`${entityPath(reference)}/${locale}`, { method: 'PUT', body: { fields } });
}

export function autoTranslateEntity(reference: EntityReference): Promise<TranslationEntity> {
  return request(`${entityPath(reference)}/auto`, { method: 'POST', body: { overwrite: false } });
}
