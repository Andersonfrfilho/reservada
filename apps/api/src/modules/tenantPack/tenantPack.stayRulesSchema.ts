// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { blockedDateBodySchema, dayOffBodySchema, seasonBodySchema } from '@/modules/stayRules/stayRule.schema';

import { packTranslationsSchema } from './tenantPack.translationsSchema';

const MAXIMUM_ENTRIES = 50;
const packageNames = z.array(z.string().trim().min(1).max(160)).max(100).default([]);

// The same rules the panel saves, with packages named instead of ids (empty = every lodging package for a season, every package for a blocked date).
// `translations` (seasons only) is the company's texts in other languages, saved apart from the rule.
function withPackageNames<TSchema extends z.ZodType>(bodySchema: TSchema, options: { readonly isTranslatable: boolean }) {
  return z.looseObject({ packageNames, translations: packTranslationsSchema.optional() }).superRefine((value, context) => {
    const { packageNames: _names, translations, ...rest } = value;
    if (translations !== undefined && !options.isTranslatable) context.addIssue({ code: 'custom', message: 'Este item não tem traduções', path: ['translations'] });
    const parsed = bodySchema.safeParse({ ...rest, packageIds: [] });
    if (!parsed.success) for (const issue of parsed.error.issues) context.addIssue({ code: 'custom', message: issue.message, path: issue.path });
  }).transform((value) => {
    const { packageNames: names, translations, ...rest } = value;
    return { packageNames: names, translations, body: bodySchema.parse({ ...rest, packageIds: [] }) as z.output<TSchema> };
  });
}

export const seasonsPackSchema = z.array(withPackageNames(seasonBodySchema, { isTranslatable: true })).max(MAXIMUM_ENTRIES).default([]);
export const staffDaysOffPackSchema = z.array(dayOffBodySchema).max(MAXIMUM_ENTRIES).default([]);
export const blockedDatesPackSchema = z.array(withPackageNames(blockedDateBodySchema, { isTranslatable: false })).max(MAXIMUM_ENTRIES).default([]);
