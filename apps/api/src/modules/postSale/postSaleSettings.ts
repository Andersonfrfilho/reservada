// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { SiteSettings } from '@/infra/database/schema';

import { DEFAULT_MILESTONE_SETTINGS, POST_SALE_MILESTONES, type MilestoneSettings, type PostSaleMilestone } from './postSale.constant';

export type PostSaleSettingsView = {
  readonly isEnabled: boolean;
  readonly returnCouponCode: string;
  readonly milestones: Readonly<Record<PostSaleMilestone, MilestoneSettings>>;
};

const milestoneSchema = z.object({
  isEnabled: z.boolean(),
  dayOffset: z.number().int().min(-30).max(120),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário no formato HH:MM'),
});

export const postSaleSettingsSchema = z.object({
  isEnabled: z.boolean(),
  returnCouponCode: z.string().trim().max(40),
  milestones: z.object(Object.fromEntries(POST_SALE_MILESTONES.map((milestone) => [milestone, milestoneSchema])) as Record<PostSaleMilestone, typeof milestoneSchema>),
});

// The company's post-sale, with the product defaults where nothing was saved (off until turned on).
export function resolvePostSaleSettings(settings: Pick<SiteSettings, 'postSale'>): PostSaleSettingsView {
  const stored = settings.postSale;
  const milestones = Object.fromEntries(POST_SALE_MILESTONES.map((milestone) => {
    const saved = stored?.milestones?.[milestone];
    const fallback = DEFAULT_MILESTONE_SETTINGS[milestone];
    return [milestone, { isEnabled: saved?.isEnabled ?? fallback.isEnabled, dayOffset: saved?.dayOffset ?? fallback.dayOffset, time: saved?.time ?? fallback.time }];
  })) as Record<PostSaleMilestone, MilestoneSettings>;
  return { isEnabled: stored?.isEnabled === true, returnCouponCode: stored?.returnCouponCode ?? '', milestones };
}
