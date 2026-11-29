// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { TranslatedSiteLocale } from '@/shared/i18n/siteLocales';
import { TRANSLATABLE_FIELDS, type TranslatableEntityType } from '@/shared/i18n/translatableFields';

export type PackTranslatedValue = string | readonly string[];
// One language block replaces what the company has in that language for the entity; a language left out is not touched.
export type PackTranslations = Partial<Record<TranslatedSiteLocale, Readonly<Record<string, PackTranslatedValue>>>>;
export type PackLocaleTexts = Partial<Record<TranslatedSiteLocale, string>>;

export type PackTranslationIssue = { readonly file: string; readonly message: string };

const LOCALE_KEYS = ['en', 'es', 'zh-CN', 'zh'] as const;

// `zh` is accepted as an alias of `zh-CN`; giving both is ambiguous.
function normalizeLocales<TValue>(value: Partial<Record<(typeof LOCALE_KEYS)[number], TValue>>): { readonly result: Partial<Record<TranslatedSiteLocale, TValue>>; readonly isAmbiguous: boolean } {
  const { zh, ...rest } = value;
  const isAmbiguous = zh !== undefined && rest['zh-CN'] !== undefined;
  return { result: zh === undefined ? rest : { ...rest, 'zh-CN': rest['zh-CN'] ?? zh }, isAmbiguous };
}

function localeShape<TSchema extends z.ZodType>(schema: TSchema) {
  return z.strictObject(Object.fromEntries(LOCALE_KEYS.map((locale) => [locale, schema.optional()])) as Record<(typeof LOCALE_KEYS)[number], z.ZodOptional<TSchema>>);
}

function withLocaleAlias<TSchema extends z.ZodType>(schema: TSchema) {
  return localeShape(schema).superRefine((value, context) => {
    if (normalizeLocales(value).isAmbiguous) context.addIssue({ code: 'custom', message: 'Use "zh" ou "zh-CN", não os dois', path: ['zh'] });
  }).transform((value) => normalizeLocales(value).result);
}

const translatedValueSchema = z.union([z.string(), z.array(z.string())]);

// `{ en: { <path>: text | list }, es: …, "zh-CN": … }`; which paths exist for the entity is checked by `findTranslationIssues`, which knows the item's name.
export const packTranslationsSchema = withLocaleAlias(z.record(z.string(), translatedValueSchema)) as unknown as z.ZodType<PackTranslations>;

// `{ en: "Drinks", es: "Bebidas" }`: one text per language (menu section names).
export const packLocaleTextsSchema = withLocaleAlias(z.string().trim().min(1).max(200)) as unknown as z.ZodType<PackLocaleTexts>;

function specOf(params: { readonly entityType: TranslatableEntityType; readonly path: string }) {
  return TRANSLATABLE_FIELDS[params.entityType].find((spec) => new RegExp(`^${spec.path.replaceAll('.', '\\.').replaceAll('*', '\\d{1,3}')}$`).test(params.path));
}

function isBlank(value: string): boolean {
  return value.trim() === '';
}

type FindIssuesParams = { readonly file: string; readonly label: string; readonly entityType: TranslatableEntityType; readonly translations: PackTranslations | undefined };

// Every unknown path, wrong kind of value (text where a list is expected and the other way round) or empty text, named by file and item.
export function findTranslationIssues(params: FindIssuesParams): PackTranslationIssue[] {
  const { file, label, entityType } = params;
  return Object.entries(params.translations ?? {}).flatMap(([locale, fields]) => Object.entries(fields).flatMap(([path, value]): PackTranslationIssue[] => {
    const where = `${label}: translations.${locale}.${path}`;
    const spec = specOf({ entityType, path });
    if (!spec) return [{ file, message: `${where}: caminho não traduzível para ${entityType}` }];
    if (spec.kind === 'list') {
      const isTextList = Array.isArray(value) && value.length > 0 && value.every((item) => item.trim() !== '');
      return isTextList ? [] : [{ file, message: `${where}: esperado uma lista de textos não vazios` }];
    }
    return typeof value === 'string' && !isBlank(value) ? [] : [{ file, message: `${where}: esperado um texto não vazio` }];
  }));
}
