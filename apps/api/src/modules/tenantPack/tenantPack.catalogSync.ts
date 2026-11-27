// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';
import type { PackageResourceLinks } from '@/modules/catalog/bookableResources.service';
import type { PackageInput, PackageView } from '@/modules/catalog/packages.service';
import type { PackageDetails } from '@/shared/booking/packageDetails.types';
import type { MenuItemView } from '@/modules/catalog/menuItems.service';

import { mediaIdOfUrl } from './tenantPack.mediaSync';
import type { MenuItemFile, PackageFile } from './tenantPack.schema';
import { inSequence, tally, type SyncContext } from './tenantPack.types';

type DesiredPackage = PackageFile[number];
type DesiredMenuItem = MenuItemFile[number];

// The pack's details with the gallery as stored URLs (the current ones: the gallery is uploaded only once, like a cover).
function desiredDetails(params: { readonly desired: DesiredPackage; readonly gallery: readonly string[] }): PackageDetails | undefined {
  const details = params.desired.details;
  if (!details) return undefined;
  const { galleryFiles: _galleryFiles, ...content } = details.content;
  return { booking: details.booking, pricing: details.pricing, content: { ...content, gallery: [...params.gallery] } };
}

function isSameLinks(params: { readonly current: PackageResourceLinks | undefined; readonly desired: PackageResourceLinks }): boolean {
  const currentIds = [...(params.current?.resourceIds ?? [])].sort().join();
  return currentIds === [...params.desired.resourceIds].sort().join()
    && (params.desired.resourceIds.length === 0 || (params.current?.holdsCheckoutDay ?? false) === params.desired.holdsCheckoutDay);
}

function isSamePackage(current: PackageView, desired: DesiredPackage): boolean {
  const details = desiredDetails({ desired, gallery: current.details.content.gallery });
  return (details === undefined || JSON.stringify(details) === JSON.stringify(current.details))
    && current.category === desired.category && current.priceCents === desired.priceCents && current.priceNote === desired.priceNote
    && current.includes === desired.includes && current.capacity === desired.capacity && current.notes === desired.notes
    && current.position === desired.position && current.isPaused === desired.isPaused
    && (desired.description === undefined || current.description === desired.description)
    && (desired.amenities === undefined || current.amenities === desired.amenities);
}

function toPackageInput(params: { readonly desired: DesiredPackage; readonly photoUrl: string | undefined; readonly details: PackageDetails | undefined }): PackageInput {
  const { photoFile: _photoFile, description, amenities, details: _details, resources: _resources, holdsCheckoutDay: _holdsCheckoutDay, ...rest } = params.desired;
  return {
    ...rest, ...(description === undefined ? {} : { description }), ...(amenities === undefined ? {} : { amenities }),
    ...(params.photoUrl ? { photoUrl: params.photoUrl } : {}), ...(params.details ? { details: params.details } : {}),
  };
}

// Uploads the pack's gallery files when the package has no gallery yet; afterwards the panel owns it.
async function resolveGallery(params: { readonly context: SyncContext; readonly tenantId: string; readonly desired: DesiredPackage; readonly current: PackageView | undefined }): Promise<readonly string[]> {
  const stored = params.current?.details.content.gallery ?? [];
  const files = params.desired.details?.content.galleryFiles ?? [];
  if (stored.length > 0 || files.length === 0) return stored;
  const { mediaStore } = params.context.services;
  const slug = params.context.pack.tenant.slug;
  const urls: string[] = [];
  for (const file of files) {
    const bytes = params.context.pack.images.get(file);
    if (bytes) urls.push(buildTenantMediaUrl({ slug, mediaId: (await mediaStore.save({ tenantId: params.tenantId, bytes })).id }));
  }
  return urls;
}

// Packages are matched by name. A photo in the pack replaces the stored one only when the bytes differ.
export async function syncPackages(context: SyncContext): Promise<void> {
  const { packagesService, mediaStore, resourcesService } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await packagesService.list({ tenantId }) : [];
  const resources = tenantId ? await resourcesService.list(tenantId) : [];
  const linksByPackage = tenantId ? await resourcesService.linksByPackage(tenantId) : new Map<string, PackageResourceLinks>();
  const slug = context.pack.tenant.slug;
  await inSequence(context.pack.packages, async (desired) => {
    const current = existing.find((item) => item.name === desired.name);
    const links = { resourceIds: desired.resources.map((key) => resources.find((resource) => resource.key === key)?.id ?? key), holdsCheckoutDay: desired.holdsCheckoutDay };
    const isLinksSame = current !== undefined && isSameLinks({ current: linksByPackage.get(current.id), desired: links });
    const bytes = desired.photoFile ? context.pack.images.get(desired.photoFile) : undefined;
    const currentPhotoId = mediaIdOfUrl(current?.photoUrl);
    const storedPhoto = tenantId && currentPhotoId ? await mediaStore.find({ tenantId, mediaId: currentPhotoId }) : undefined;
    const isPhotoSame = bytes === undefined || (storedPhoto !== undefined && Buffer.from(bytes).equals(storedPhoto.bytes));
    const isGalleryPending = (current?.details.content.gallery.length ?? 0) === 0 && (desired.details?.content.galleryFiles.length ?? 0) > 0;
    if (current && isSamePackage(current, desired) && isPhotoSame && isLinksSame && !isGalleryPending) return tally(context, 'packages', 'unchanged');
    tally(context, 'packages', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    const photoId = bytes && !isPhotoSame ? (await mediaStore.save({ tenantId, bytes })).id : undefined;
    const photoUrl = photoId ? buildTenantMediaUrl({ slug, mediaId: photoId }) : undefined;
    const details = desiredDetails({ desired, gallery: await resolveGallery({ context, tenantId, desired, current }) });
    const input = toPackageInput({ desired, photoUrl, details });
    const packageId = current ? current.id : (await packagesService.create({ tenantId, input })).id;
    if (current) await packagesService.update({ tenantId, packageId, changes: input });
    if (!current || !isLinksSame) await resourcesService.setPackageLinks({ tenantId, packageId, links });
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
