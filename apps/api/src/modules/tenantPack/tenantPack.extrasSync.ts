// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

import { tally, type SyncContext } from './tenantPack.types';

const CAMPAIGN_FIELDS = ['title', 'text', 'discountPercent', 'validFrom', 'validTo', 'isActive', 'isAutomatic', 'terms'] as const;

// Like the rest of the profile, the pack's campaign replaces the company's first one (a blank code keeps the stored one).
export async function syncCampaign(context: SyncContext): Promise<void> {
  const { campaign } = context.pack.tenant;
  if (!campaign) return;
  const existing = context.tenantId ? await context.services.campaigns.readPackCampaign({ tenantId: context.tenantId, timezone: BUSINESS_TIME_ZONE }) : undefined;
  const isNew = existing === undefined;
  const isSame = !isNew && CAMPAIGN_FIELDS.every((field) => existing[field] === campaign[field]);
  tally(context, 'campaign', isNew ? 'created' : isSame ? 'unchanged' : 'updated');
  if (isSame || context.isDryRun || !context.tenantId) return;
  await context.services.campaigns.savePackCampaign({ tenantId: context.tenantId, timezone: BUSINESS_TIME_ZONE, input: campaign });
}

// The chosen palette becomes the real theme only while the company has none saved (the panel's choice always wins later).
export async function syncDefaultTheme(context: SyncContext): Promise<void> {
  const { defaultThemePresetId, siteSettings } = context.pack.tenant;
  if (defaultThemePresetId === undefined) return;
  const preset = siteSettings.themePresets?.find((candidate) => candidate.id === defaultThemePresetId);
  if (!preset) return;
  const hasTheme = context.tenantId !== undefined && Object.keys((await context.services.tenantsService.getSiteSettings(context.tenantId)).theme ?? {}).length > 0;
  tally(context, 'theme', hasTheme ? 'unchanged' : 'created');
  if (hasTheme || context.isDryRun || !context.tenantId) return;
  await context.services.tenantsService.mutateSiteSettings({
    tenantId: context.tenantId, actorId: undefined, ip: 'tenant-import', mutate: async (current) => ({ ...current, theme: { ...preset.tokens } }),
  });
}
