// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isDeepStrictEqual } from 'node:util';

import type { BusinessHoursEntry, SiteSettings } from '@/infra/database/schema';
import type { Tenant } from '@/modules/tenants/tenants.service';

import type { TenantFile } from './tenantPack.schema';
import { tally, type InitialOwner, type SyncContext } from './tenantPack.types';

const IMPORT_IP = 'tenant-import';

// The headquarters (first unit) supplies hours, location and WhatsApp when it declares them; branches wait for their own spec.
export function resolveHeadquarters(tenant: TenantFile): { readonly businessHours: BusinessHoursEntry[]; readonly siteSettings: SiteSettings } {
  const headquarters = tenant.units[0];
  // `audioFile` is a path inside the pack: the media step stores the file and keeps only its id.
  // `segments` name packages, which only exist after the catalog step: `syncSegments` writes them.
  const { ambientSound, segments: _segments, ...packSettings } = tenant.siteSettings;
  const { audioFile: _audioFile, ...storedAmbientSound } = ambientSound ?? { isEnabled: false };
  const siteSettings: SiteSettings = { ...packSettings, ...(ambientSound ? { ambientSound: storedAmbientSound } : {}) };
  const location = headquarters?.location ?? siteSettings.location;
  return {
    businessHours: headquarters?.businessHours ?? tenant.businessHours,
    siteSettings: {
      ...siteSettings,
      socialLinks: { ...siteSettings.socialLinks, ...(headquarters?.whatsapp ? { whatsapp: headquarters.whatsapp } : {}) },
      ...(location ? { location } : {}),
    },
  };
}

function sameJson(left: unknown, right: unknown): boolean {
  return isDeepStrictEqual(JSON.parse(JSON.stringify(left)), JSON.parse(JSON.stringify(right)));
}

function withoutMedia(settings: SiteSettings): unknown {
  const { brand: _brand, theme: _theme, heroPhotoIds: _hero, galleryPhotoIds: _gallery, restaurantPhotoIds: _restaurant, commonPhotoIds: _common, segments: _segments, ambientSound, ...rest } = settings;
  const { audioId: _audioId, ...ambientWithoutAudio } = ambientSound ?? { isEnabled: false };
  return ambientSound && Object.keys(ambientWithoutAudio).some((key) => key !== 'isEnabled' || ambientWithoutAudio.isEnabled) ? { ...rest, ambientSound: ambientWithoutAudio } : rest;
}

// Creates the tenant, or aligns the existing one found by slug; the media ids it already has are kept (the media step handles them).
export async function syncTenantProfile(context: SyncContext): Promise<Tenant | undefined> {
  const { tenantsService } = context.services;
  const { tenant } = context.pack;
  const { businessHours, siteSettings } = resolveHeadquarters(tenant);
  const existing = await tenantsService.findBySlugOrUndefined(tenant.slug);
  if (!existing) {
    tally(context, 'tenant', 'created');
    if (context.isDryRun) return undefined;
    const created = await tenantsService.create({ slug: tenant.slug, name: tenant.name, timezone: tenant.timezone, businessHours, siteSettings });
    context.tenantId = created.id;
    return created;
  }
  context.tenantId = existing.id;
  const sortedHours = [...businessHours].sort((left, right) => left.weekday - right.weekday || left.opensAt.localeCompare(right.opensAt));
  const isSame = existing.name === tenant.name && existing.timezone === tenant.timezone
    && sameJson(existing.businessHours, sortedHours) && sameJson(withoutMedia(existing.siteSettings), withoutMedia(siteSettings));
  tally(context, 'tenant', isSame ? 'unchanged' : 'updated');
  if (!isSame && !context.isDryRun) {
    await tenantsService.importProfile({ tenantId: existing.id, name: tenant.name, timezone: tenant.timezone, businessHours, siteSettings });
  }
  return existing;
}

// The first owner is created only while the tenant has no staff at all; later runs never touch accounts.
export async function syncInitialOwner(params: { readonly context: SyncContext; readonly owner: InitialOwner | undefined }): Promise<void> {
  const { context, owner } = params;
  if (!owner) return;
  const { staffUsersService } = context.services;
  const hasStaff = context.tenantId ? (await staffUsersService.list(context.tenantId)).length > 0 : false;
  if (hasStaff) return tally(context, 'owner', 'unchanged');
  tally(context, 'owner', 'created');
  if (context.isDryRun || !context.tenantId) return;
  await staffUsersService.createInitialOwner({ tenantId: context.tenantId, ip: IMPORT_IP, ...owner });
}
