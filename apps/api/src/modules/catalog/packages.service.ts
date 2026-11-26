// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Product } from '@adatechnology/catalog-contracts';
import type { CatalogModule } from '@adatechnology/catalog-module';

import { NotFoundError } from '@/shared/errors/AppError';

import { CATALOG_NAME, CatalogDirectory, PACKAGE_SECTION, readAttribute } from './catalogModule';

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
};

export type PackageView = Omit<PackageInput, 'description' | 'photoUrl'> & { readonly id: string; readonly description: string; readonly photoUrl: string | null };

export type ListPackagesParams = {
  readonly tenantId: string;
  readonly onlyActive?: boolean;
  readonly category?: PackageCategory;
};

const CATEGORY_BY_SECTION: Readonly<Record<string, PackageCategory>> = { [PACKAGE_SECTION.lodging]: 'lodging', [PACKAGE_SECTION.event]: 'event' };

// Packages are products of the "Pacotes" catalog (catalog-module): section = lodging/event, price null = on request,
// attributes = capacity, includes, notes and the price note. Edited in the panel by products-ui.
export class PackagesService {
  private readonly directory: CatalogDirectory;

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
      attributes: { capacity: input.capacity, includes: input.includes, notes: input.notes, priceNote: input.priceNote },
    });
    if (input.isPaused) await this.catalog.useCases.updateProduct.execute({ companyId: tenantId, id: product.id, active: false });
    return toView({ ...product, sectionName: PACKAGE_SECTION[input.category], active: !input.isPaused });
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
    position: product.sortOrder,
    isPaused: !product.active,
    description: product.description ?? '',
    photoUrl: product.imageUrl,
  };
}
