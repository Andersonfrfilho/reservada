// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { blockedDateBodySchema, dayOffBodySchema, seasonBodySchema } from '@/modules/stayRules/stayRule.schema';

const MAXIMUM_ENTRIES = 50;
const packageNames = z.array(z.string().trim().min(1).max(160)).max(100).default([]);

// The same rules the panel saves, with packages named instead of ids (empty = every lodging package for a season, every package for a blocked date).
function withPackageNames<TSchema extends z.ZodType>(bodySchema: TSchema) {
  return z.looseObject({ packageNames }).superRefine((value, context) => {
    const { packageNames: _names, ...rest } = value;
    const parsed = bodySchema.safeParse({ ...rest, packageIds: [] });
    if (!parsed.success) for (const issue of parsed.error.issues) context.addIssue({ code: 'custom', message: issue.message, path: issue.path });
  }).transform((value) => {
    const { packageNames: names, ...rest } = value;
    return { packageNames: names, body: bodySchema.parse({ ...rest, packageIds: [] }) as z.output<TSchema> };
  });
}

export const seasonsPackSchema = z.array(withPackageNames(seasonBodySchema)).max(MAXIMUM_ENTRIES).default([]);
export const staffDaysOffPackSchema = z.array(dayOffBodySchema).max(MAXIMUM_ENTRIES).default([]);
export const blockedDatesPackSchema = z.array(withPackageNames(blockedDateBodySchema)).max(MAXIMUM_ENTRIES).default([]);
