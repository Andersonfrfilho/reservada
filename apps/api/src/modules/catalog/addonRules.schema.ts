// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ADDON_CATEGORIES, DEFAULT_ADDON_RULES, MAXIMUM_ADDON_ITEMS, MAXIMUM_ADDON_NOTICE_DAYS, type AddonRules } from '@/shared/booking/addons';
import { OCCASION_KINDS } from '@/shared/booking/welcomeOptions';

export const addonRulesSchema = z.object({
  occasionKinds: z.array(z.enum(OCCASION_KINDS)).max(OCCASION_KINDS.length).default([]),
  categories: z.array(z.enum(ADDON_CATEGORIES)).min(1, 'Escolha onde o opcional aparece').max(ADDON_CATEGORIES.length).default([...DEFAULT_ADDON_RULES.categories]),
  packageIds: z.array(z.string().uuid()).max(100).default([]),
  minimumNoticeDays: z.number().int().min(0).max(MAXIMUM_ADDON_NOTICE_DAYS).nullable().default(null),
  items: z.array(z.string().trim().min(1).max(120)).max(MAXIMUM_ADDON_ITEMS).default([]),
});

// Stored data is trusted only after parsing: a hand-edited attribute that no longer validates reads as the default rules.
export function readAddonRules(value: unknown): AddonRules {
  const parsed = addonRulesSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : DEFAULT_ADDON_RULES;
}
