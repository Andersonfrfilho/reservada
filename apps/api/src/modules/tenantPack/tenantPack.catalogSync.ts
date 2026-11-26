// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';
import type { PackageInput, PackageView } from '@/modules/catalog/packages.service';
import type { MenuItemView } from '@/modules/catalog/menuItems.service';

import { mediaIdOfUrl } from './tenantPack.mediaSync';
import type { MenuItemFile, PackageFile } from './tenantPack.schema';
import { inSequence, tally, type SyncContext } from './tenantPack.types';

type DesiredPackage = PackageFile[number];
type DesiredMenuItem = MenuItemFile[number];

function isSamePackage(current: PackageView, desired: DesiredPackage): boolean {
  return current.category === desired.category && current.priceCents === desired.priceCents && current.priceNote === desired.priceNote
    && current.includes === desired.includes && current.capacity === desired.capacity && current.notes === desired.notes
    && current.position === desired.position && current.isPaused === desired.isPaused
    && (desired.description === undefined || current.description === desired.description)
    && (desired.amenities === undefined || current.amenities === desired.amenities);
}

function toPackageInput(params: { readonly desired: DesiredPackage; readonly photoUrl: string | undefined }): PackageInput {
  const { photoFile: _photoFile, description, amenities, ...rest } = params.desired;
  return {
    ...rest, ...(description === undefined ? {} : { description }), ...(amenities === undefined ? {} : { amenities }),
    ...(params.photoUrl ? { photoUrl: params.photoUrl } : {}),
  };
}

// Packages are matched by name. A photo in the pack replaces the stored one only when the bytes differ.
export async function syncPackages(context: SyncContext): Promise<void> {
  const { packagesService, mediaStore } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await packagesService.list({ tenantId }) : [];
  const slug = context.pack.tenant.slug;
  await inSequence(context.pack.packages, async (desired) => {
    const current = existing.find((item) => item.name === desired.name);
    const bytes = desired.photoFile ? context.pack.images.get(desired.photoFile) : undefined;
    const currentPhotoId = mediaIdOfUrl(current?.photoUrl);
    const storedPhoto = tenantId && currentPhotoId ? await mediaStore.find({ tenantId, mediaId: currentPhotoId }) : undefined;
    const isPhotoSame = bytes === undefined || (storedPhoto !== undefined && Buffer.from(bytes).equals(storedPhoto.bytes));
    if (current && isSamePackage(current, desired) && isPhotoSame) return tally(context, 'packages', 'unchanged');
    tally(context, 'packages', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    const photoId = bytes && !isPhotoSame ? (await mediaStore.save({ tenantId, bytes })).id : undefined;
    const photoUrl = photoId ? buildTenantMediaUrl({ slug, mediaId: photoId }) : undefined;
    const input = toPackageInput({ desired, photoUrl });
    if (!current) {
      await packagesService.create({ tenantId, input });
      return;
    }
    await packagesService.update({ tenantId, packageId: current.id, changes: input });
    if (photoId && currentPhotoId) await mediaStore.remove({ tenantId, mediaId: currentPhotoId });
  });
}

function isSameMenuItem(current: MenuItemView, desired: DesiredMenuItem): boolean {
  return current.category === desired.category && current.description === desired.description && current.priceCents === desired.priceCents
    && current.position === desired.position && current.serveFrom === desired.serveFrom && current.serveUntil === desired.serveUntil
    && [...current.weekdays].sort().join() === [...desired.weekdays].sort().join();
}

// Dishes are matched by name.
export async function syncMenuItems(context: SyncContext): Promise<void> {
  const { menuItemsService } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await menuItemsService.list({ tenantId }) : [];
  await inSequence(context.pack.menuItems, async (desired) => {
    const current = existing.find((item) => item.name === desired.name);
    if (current && isSameMenuItem(current, desired)) return tally(context, 'menuItems', 'unchanged');
    tally(context, 'menuItems', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    if (current) return menuItemsService.update({ tenantId, itemId: current.id, changes: desired });
    await menuItemsService.create({ tenantId, input: { ...desired, isAvailable: true } });
  });
}
