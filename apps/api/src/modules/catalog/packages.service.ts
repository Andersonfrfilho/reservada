// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Product } from '@adatechnology/catalog-contracts';
import type { CatalogModule } from '@adatechnology/catalog-module';

import { NotFoundError } from '@/shared/errors/AppError';

import type { PackageDetails } from '@/shared/booking/packageDetails.types';

import { CATALOG_NAME, CatalogDirectory, PACKAGE_SECTION, readAttribute } from './catalogModule';
import { EMPTY_PACKAGE_DETAILS, readPackageDetails } from './packageDetails.schema';

export type PackageCategory = keyof typeof PACKAGE_SECTION;

export type PackageInput = {
  readonly category: PackageCategory;
  readonly name: string;
  readonly priceCents: number | null;
  readonly priceNote: string;
  readonly includes: string;
  readonly capacity: string;
  readonly notes: string;
  readonly position: number;
  readonly isPaused: boolean;
  readonly description?: string;
  readonly photoUrl?: string;
  readonly amenities?: string;
  // Booking rules, pricing and rich content (spec 006), validated by `packageDetailsSchema` before it gets here.
  readonly details?: PackageDetails;
};

export type PackageView = Omit<PackageInput, 'description' | 'photoUrl' | 'amenities' | 'details'> & {
  readonly id: string; readonly description: string; readonly photoUrl: string | null; readonly amenities: string; readonly details: PackageDetails;
};

export type PackageChanges = Partial<Pick<PackageInput, 'category' | 'name' | 'priceCents' | 'priceNote' | 'includes' | 'capacity' | 'notes' | 'position' | 'isPaused' | 'description' | 'photoUrl' | 'amenities' | 'details'>>;

export type ListPackagesParams = {
  readonly tenantId: string;
  readonly onlyActive?: boolean;
  readonly category?: PackageCategory;
};

const CATEGORY_BY_SECTION: Readonly<Record<string, PackageCategory>> = { [PACKAGE_SECTION.lodging]: 'lodging', [PACKAGE_SECTION.event]: 'event' };

// Packages are products of the "Pacotes" catalog (catalog-module): section = lodging/event, price null = on request,
// attributes = capacity, includes, notes, the price note and amenities (comma-separated tags). Edited in the panel by products-ui.
export class PackagesService {
  private readonly directory: CatalogDirectory;
  // Plugged by the application: a package's price or rules changed (the portals must hear of it).
  onChanged?: (tenantId: string) => Promise<void>;

  constructor(private readonly catalog: CatalogModule) {
    this.directory = new CatalogDirectory(catalog);
  }

  async list(params: ListPackagesParams): Promise<PackageView[]> {
    const catalogId = await this.directory.catalogId({ tenantId: params.tenantId, name: CATALOG_NAME.PACKAGES });
    const products = await this.directory.products({ tenantId: params.tenantId, catalogId });
    return products.map(toView)
      .filter((item) => (!params.onlyActive || !item.isPaused) && (!params.category || item.category === params.category))
      .sort((left, right) => left.category.localeCompare(right.category) || left.position - right.position || left.name.localeCompare(right.name, 'pt-BR'));
  }

  async findById(params: { readonly tenantId: string; readonly packageId: string }): Promise<PackageView> {
    const found = (await this.list({ tenantId: params.tenantId })).find((item) => item.id === params.packageId);
    if (!found) throw new NotFoundError('Pacote');
    return found;
  }

  async create(params: { readonly tenantId: string; readonly input: PackageInput }): Promise<PackageView> {
    const { tenantId, input } = params;
    const catalogId = await this.directory.catalogId({ tenantId, name: CATALOG_NAME.PACKAGES });
    const sectionId = await this.directory.sectionId({ tenantId, catalogId, name: PACKAGE_SECTION[input.category] });
    const product = await this.catalog.useCases.createProduct.execute({
      companyId: tenantId, catalogId, sectionId, name: input.name, priceInCents: input.priceCents, sortOrder: input.position,
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(input.photoUrl === undefined ? {} : { imageUrl: input.photoUrl }),
      attributes: {
        capacity: input.capacity, includes: input.includes, notes: input.notes, priceNote: input.priceNote,
        ...(input.amenities === undefined ? {} : { amenities: input.amenities }), ...(input.details === undefined ? {} : { details: input.details }),
      },
    });
    if (input.isPaused) await this.catalog.useCases.updateProduct.execute({ companyId: tenantId, id: product.id, active: false });
    return toView({ ...product, sectionName: PACKAGE_SECTION[input.category], active: !input.isPaused });
  }

  // Merges into the stored attributes: the known ones are rebuilt from the view, so none is lost.
  async update(params: { readonly tenantId: string; readonly packageId: string; readonly changes: PackageChanges }): Promise<void> {
    const { tenantId, changes } = params;
    const current = await this.findById({ tenantId, packageId: params.packageId });
    const next = { ...current, ...changes };
    const catalogId = await this.directory.catalogId({ tenantId, name: CATALOG_NAME.PACKAGES });
    const sectionId = changes.category === undefined || changes.category === current.category
      ? undefined : await this.directory.sectionId({ tenantId, catalogId, name: PACKAGE_SECTION[changes.category] });
    await this.catalog.useCases.updateProduct.execute({
      companyId: tenantId, id: current.id, name: next.name, priceInCents: next.priceCents, sortOrder: next.position, active: !next.isPaused,
      ...(sectionId === undefined ? {} : { sectionId }),
      ...(changes.description === undefined ? {} : { description: changes.description }),
      ...(changes.photoUrl === undefined ? {} : { imageUrl: changes.photoUrl }),
      attributes: { capacity: next.capacity, includes: next.includes, notes: next.notes, priceNote: next.priceNote, amenities: next.amenities, details: next.details },
    });
    await this.onChanged?.(tenantId);
  }
}

function toView(product: Product): PackageView {
  return {
    id: product.id,
    category: CATEGORY_BY_SECTION[product.sectionName ?? ''] ?? 'lodging',
    name: product.name,
    priceCents: product.priceInCents,
    priceNote: readAttribute(product, 'priceNote'),
    includes: readAttribute(product, 'includes'),
    capacity: readAttribute(product, 'capacity'),
    notes: readAttribute(product, 'notes'),
    amenities: readAttribute(product, 'amenities'),
    position: product.sortOrder,
    isPaused: !product.active,
    description: product.description ?? '',
    photoUrl: product.imageUrl,
    details: product.attributes?.['details'] === undefined ? EMPTY_PACKAGE_DETAILS : readPackageDetails(product.attributes['details']),
  };
}
