// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageResourceLinks } from '@/modules/catalog/bookableResources.service';
import type { PackageInput, PackageView } from '@/modules/catalog/packages.service';
import type { PackageDetails } from '@/shared/booking/packageDetails.types';
import type { MenuItemView } from '@/modules/catalog/menuItems.service';

import { planPackageMedia, removeReplacedMedia, uploadPackageMedia } from './tenantPack.packageMedia';
import type { MenuItemFile, PackageFile } from './tenantPack.schema';
import { inSequence, tally, type SyncContext } from './tenantPack.types';

type DesiredPackage = PackageFile[number];
type DesiredMenuItem = MenuItemFile[number];

// The pack's details with the gallery as stored URLs (resolved by `planPackageMedia`).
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
    && current.name === desired.name && current.category === desired.category && current.priceCents === desired.priceCents && current.priceNote === desired.priceNote
    && current.includes === desired.includes && current.capacity === desired.capacity && current.notes === desired.notes
    && current.position === desired.position && current.isPaused === desired.isPaused
    && (desired.description === undefined || current.description === desired.description)
    && (desired.amenities === undefined || current.amenities === desired.amenities);
}

function toPackageInput(params: { readonly desired: DesiredPackage; readonly photoUrl: string | undefined; readonly details: PackageDetails | undefined }): PackageInput {
  const { photoFile: _photoFile, description, amenities, details: _details, resources: _resources, holdsCheckoutDay: _holdsCheckoutDay, formerNames: _formerNames, ...rest } = params.desired;
  return {
    ...rest, ...(description === undefined ? {} : { description }), ...(amenities === undefined ? {} : { amenities }),
    ...(params.photoUrl ? { photoUrl: params.photoUrl } : {}), ...(params.details ? { details: params.details } : {}),
  };
}

// Packages are matched by name, or by a former name (the package is renamed and keeps its id). Photos follow the pack exactly (see `planPackageMedia`): same bytes are left alone, a photo no
// longer listed is taken off and its media deleted (counted as "removed").
export async function syncPackages(context: SyncContext): Promise<void> {
  const { packagesService, resourcesService, productPhotos } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await packagesService.list({ tenantId }) : [];
  const resources = tenantId ? await resourcesService.list(tenantId) : [];
  const linksByPackage = tenantId ? await resourcesService.linksByPackage(tenantId) : new Map<string, PackageResourceLinks>();
  await inSequence(context.pack.packages, async (desired) => {
    const current = existing.find((item) => item.name === desired.name) ?? existing.find((item) => desired.formerNames.includes(item.name));
    const links = { resourceIds: desired.resources.map((key) => resources.find((resource) => resource.key === key)?.id ?? key), holdsCheckoutDay: desired.holdsCheckoutDay };
    const isLinksSame = current !== undefined && isSameLinks({ current: linksByPackage.get(current.id), desired: links });
    const media = await planPackageMedia({ context, tenantId, desired, current });
    if (media.removedCount > 0) tally(context, 'packagePhotos', 'removed', media.removedCount);
    if (current && isSamePackage(current, desired) && media.isSame && isLinksSame) return tally(context, 'packages', 'unchanged');
    tally(context, 'packages', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    const uploaded = await uploadPackageMedia({ context, tenantId, plan: media });
    const details = desiredDetails({ desired, gallery: uploaded.gallery ?? current?.details.content.gallery ?? [] });
    const input = toPackageInput({ desired, photoUrl: uploaded.coverUrl, details });
    const packageId = current ? current.id : (await packagesService.create({ tenantId, input })).id;
    if (current) await packagesService.update({ tenantId, packageId, changes: input });
    if (media.cover === 'remove') await productPhotos.clear({ tenantId, productId: packageId });
    if (!current || !isLinksSame) await resourcesService.setPackageLinks({ tenantId, packageId, links });
    const replacedCover = media.cover === 'keep' ? [] : [current?.photoUrl];
    await removeReplacedMedia({ context, tenantId, urls: [...replacedCover, ...media.removedGalleryUrls] });
  });
}

function isSameMenuItem(current: MenuItemView, desired: DesiredMenuItem): boolean {
  return current.category === desired.category && current.description === desired.description && current.priceCents === desired.priceCents
    && current.position === desired.position && current.serveFrom === desired.serveFrom && current.serveUntil === desired.serveUntil
    && [...current.weekdays].sort().join() === [...desired.weekdays].sort().join()
    && current.minimumAge === (desired.minimumAge ?? null) && current.audience === (desired.audience ?? 'everyone') && current.accompaniments === desired.accompaniments
    && current.includedSides === desired.includedSides && current.isSoldWithDish === desired.isSoldWithDish && current.serves === desired.serves;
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
  if (context.isDryRun || !tenantId) return;
  const categories = context.pack.menuItems.map((item) => item.category.trim());
  const order = context.pack.tenant.menuSectionOrder ?? [...new Set(categories)];
  await menuItemsService.setSectionOrder({ tenantId, names: order });
}
