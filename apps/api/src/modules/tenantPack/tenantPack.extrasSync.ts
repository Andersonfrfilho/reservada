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

// Same rule for the night palette, judged on its own: a company with a light theme but no dark one still receives the pack's.
export async function syncDefaultDarkTheme(context: SyncContext): Promise<void> {
  const { defaultDarkThemePresetId, defaultDarkTheme, siteSettings } = context.pack.tenant;
  const preset = defaultDarkThemePresetId === undefined ? undefined : siteSettings.themePresets?.find((candidate) => candidate.id === defaultDarkThemePresetId);
  const dark = defaultDarkTheme ?? preset?.tokens;
  if (!dark) return;
  const hasDark = context.tenantId !== undefined && (await context.services.tenantsService.getSiteSettings(context.tenantId)).theme?.dark !== undefined;
  tally(context, 'theme', hasDark ? 'unchanged' : 'created');
  if (hasDark || context.isDryRun || !context.tenantId) return;
  await context.services.tenantsService.mutateSiteSettings({
    tenantId: context.tenantId, actorId: undefined, ip: 'tenant-import', mutate: async (current) => ({ ...current, theme: { ...current.theme, dark: { ...dark } } }),
  });
}

const LIGHT_TOKEN_KEYS = ['primaryColor', 'accentColor', 'backgroundColor', 'surfaceColor', 'inkColor', 'lineColor', 'onPrimaryColor'] as const;

// The pack's imposed light palette and logo option win over what is saved; everything else in the theme stays.
export async function syncImposedTheme(context: SyncContext): Promise<void> {
  const { themePresetId, isLogoFollowingTheme, siteSettings } = context.pack.tenant;
  const preset = themePresetId === undefined ? undefined : siteSettings.themePresets?.find((candidate) => candidate.id === themePresetId);
  if (!preset && isLogoFollowingTheme === undefined) return;
  const current = context.tenantId === undefined ? {} : (await context.services.tenantsService.getSiteSettings(context.tenantId)).theme ?? {};
  const wanted: Record<string, unknown> = { ...current };
  if (preset) for (const key of LIGHT_TOKEN_KEYS) wanted[key] = (preset.tokens as Record<string, unknown>)[key] ?? null;
  if (isLogoFollowingTheme !== undefined) wanted.isLogoFollowingTheme = isLogoFollowingTheme;
  const isSame = JSON.stringify(wanted) === JSON.stringify(current);
  tally(context, 'theme', isSame ? 'unchanged' : 'updated');
  if (isSame || context.isDryRun || !context.tenantId) return;
  await context.services.tenantsService.mutateSiteSettings({
    tenantId: context.tenantId, actorId: undefined, ip: 'tenant-import', mutate: async (settings) => ({ ...settings, theme: { ...settings.theme, ...wanted } as typeof settings.theme }),
  });
}
