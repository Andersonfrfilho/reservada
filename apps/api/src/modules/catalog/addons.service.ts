// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readOrderEligibility, toOrderEligibilityAttributes, type OrderEligibility } from '@/shared/booking/orderEligibility';
import type { Product } from '@adatechnology/catalog-contracts';
import type { CatalogModule } from '@adatechnology/catalog-module';

import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { DEFAULT_ADDON_RULES, type AddonRules, type AddonView } from '@/shared/booking/addons';

import { readAddonRules } from './addonRules.schema';
import { CATALOG_NAME, CatalogDirectory, readAttribute } from './catalogModule';

export type AddonGroupView = { readonly id: string; readonly name: string; readonly position: number; readonly addonCount: number };

export type AddonInput = {
  readonly groupName: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number | null;
  readonly priceNote: string;
  readonly position: number;
  readonly isPaused: boolean;
  readonly photoUrl?: string | undefined;
  readonly rules: AddonRules;
  // Absent keeps what the product has (update) or means everyone (create).
  readonly eligibility?: OrderEligibility | undefined;
};

// Optional extras are products of the "Opcionais" catalog (catalog-module): the section is the group the company named
// ("Comemorações", "Experiências"), price null = on request, the rules live in `attributes.addon`. The products screen edits the rest.
export class AddonsService {
  private readonly directory: CatalogDirectory;

  constructor(private readonly catalog: CatalogModule) {
    this.directory = new CatalogDirectory(catalog);
  }

  async list(params: { readonly tenantId: string; readonly onlyActive?: boolean }): Promise<AddonView[]> {
    const catalogId = await this.directory.catalogId({ tenantId: params.tenantId, name: CATALOG_NAME.ADDONS });
    const [products, sections] = await Promise.all([
      this.directory.products({ tenantId: params.tenantId, catalogId }), this.directory.sections({ tenantId: params.tenantId, catalogId }),
    ]);
    const positionByGroup = new Map(sections.map((section) => [section.name, section.sortOrder ?? 0]));
    return products.map((product) => toView(product, positionByGroup.get(product.sectionName ?? '') ?? 0))
      .filter((addon) => !params.onlyActive || !addon.isPaused)
      .sort((left, right) => left.groupPosition - right.groupPosition || left.position - right.position || left.name.localeCompare(right.name, 'pt-BR'));
  }

  // The company's groups ("Comemorações", "Experiências"…): sections of the Opcionais catalog, in the order the owner set.
  async groups(tenantId: string): Promise<AddonGroupView[]> {
    const catalogId = await this.directory.catalogId({ tenantId, name: CATALOG_NAME.ADDONS });
    const [sections, products] = await Promise.all([this.directory.sections({ tenantId, catalogId }), this.directory.products({ tenantId, catalogId })]);
    return sections.map((section) => ({ id: section.id, name: section.name, position: section.sortOrder ?? 0, addonCount: products.filter((product) => product.sectionId === section.id).length }))
      .sort((left, right) => left.position - right.position || left.name.localeCompare(right.name, 'pt-BR'));
  }

  async createGroup(params: { readonly tenantId: string; readonly name: string }): Promise<AddonGroupView[]> {
    const catalogId = await this.directory.catalogId({ tenantId: params.tenantId, name: CATALOG_NAME.ADDONS });
    const existing = await this.groups(params.tenantId);
    if (existing.some((group) => group.name.toLowerCase() === params.name.toLowerCase())) throw new ValidationError('Já existe um grupo com esse nome', { field: 'name' });
    const position = existing.reduce((highest, group) => Math.max(highest, group.position), -1) + 1;
    await this.catalog.useCases.createSection.execute({ companyId: params.tenantId, catalogId, name: params.name, sortOrder: position });
    return this.groups(params.tenantId);
  }

  async updateGroup(params: { readonly tenantId: string; readonly groupId: string; readonly name?: string | undefined; readonly position?: number | undefined }): Promise<AddonGroupView[]> {
    const current = (await this.groups(params.tenantId)).find((group) => group.id === params.groupId);
    if (!current) throw new NotFoundError('Grupo');
    await this.catalog.useCases.updateSection.execute({
      companyId: params.tenantId, id: params.groupId, ...(params.name === undefined ? {} : { name: params.name }), ...(params.position === undefined ? {} : { sortOrder: params.position }),
    });
    return this.groups(params.tenantId);
  }

  // A group with add-ons cannot go: move or remove them first.
  async deleteGroup(params: { readonly tenantId: string; readonly groupId: string }): Promise<AddonGroupView[]> {
    const current = (await this.groups(params.tenantId)).find((group) => group.id === params.groupId);
    if (!current) throw new NotFoundError('Grupo');
    if (current.addonCount > 0) throw new ValidationError('Mova ou remova os opcionais deste grupo antes de apagá-lo', { field: 'groupId' });
    await this.catalog.useCases.deleteSection.execute({ companyId: params.tenantId, id: params.groupId });
    return this.groups(params.tenantId);
  }

  async findById(params: { readonly tenantId: string; readonly addonId: string }): Promise<AddonView> {
    const found = (await this.list({ tenantId: params.tenantId })).find((addon) => addon.id === params.addonId);
    if (!found) throw new NotFoundError('Opcional');
    return found;
  }

  async create(params: { readonly tenantId: string; readonly input: AddonInput; readonly groupPosition?: number }): Promise<AddonView> {
    const { tenantId, input } = params;
    const catalogId = await this.directory.catalogId({ tenantId, name: CATALOG_NAME.ADDONS });
    const sectionId = await this.directory.sectionId({ tenantId, catalogId, name: input.groupName });
    if (params.groupPosition !== undefined) await this.catalog.useCases.updateSection.execute({ companyId: tenantId, id: sectionId, sortOrder: params.groupPosition });
    const product = await this.catalog.useCases.createProduct.execute({
      companyId: tenantId, catalogId, sectionId, name: input.name, description: input.description, priceInCents: input.priceCents, sortOrder: input.position,
      ...(input.photoUrl === undefined ? {} : { imageUrl: input.photoUrl }),
      attributes: { priceNote: input.priceNote, addon: input.rules, ...(input.eligibility ? toOrderEligibilityAttributes(input.eligibility) : {}) },
    });
    if (input.isPaused) await this.catalog.useCases.updateProduct.execute({ companyId: tenantId, id: product.id, active: false });
    return this.findById({ tenantId, addonId: product.id });
  }

  async update(params: { readonly tenantId: string; readonly addonId: string; readonly input: Omit<AddonInput, 'photoUrl'> & { readonly photoUrl?: string | undefined } }): Promise<void> {
    const { tenantId, input } = params;
    const catalogId = await this.directory.catalogId({ tenantId, name: CATALOG_NAME.ADDONS });
    const sectionId = await this.directory.sectionId({ tenantId, catalogId, name: input.groupName });
    await this.catalog.useCases.updateProduct.execute({
      companyId: tenantId, id: params.addonId, sectionId, name: input.name, description: input.description, priceInCents: input.priceCents, sortOrder: input.position,
      active: !input.isPaused, ...(input.photoUrl === undefined ? {} : { imageUrl: input.photoUrl }),
      attributes: { priceNote: input.priceNote, addon: input.rules, ...toOrderEligibilityAttributes(input.eligibility ?? (await this.findById({ tenantId, addonId: params.addonId })).eligibility) },
    });
  }

  // The panel's rules editor: only the rules change, name, price and photo stay with the products screen.
  async updateRules(params: { readonly tenantId: string; readonly addonId: string; readonly rules: AddonRules }): Promise<void> {
    const current = await this.findById({ tenantId: params.tenantId, addonId: params.addonId });
    await this.catalog.useCases.updateProduct.execute({
      companyId: params.tenantId, id: current.id, attributes: { priceNote: current.priceNote, addon: params.rules, ...toOrderEligibilityAttributes(current.eligibility) },
    });
  }
}

function toView(product: Product, groupPosition: number): AddonView {
  return {
    id: product.id,
    name: product.name,
    description: product.description ?? '',
    groupName: product.sectionName ?? '',
    groupPosition,
    position: product.sortOrder,
    priceCents: product.priceInCents,
    priceNote: readAttribute(product, 'priceNote'),
    photoUrl: product.imageUrl,
    isPaused: !product.active,
    rules: product.attributes?.['addon'] === undefined ? DEFAULT_ADDON_RULES : readAddonRules(product.attributes['addon']),
    eligibility: readOrderEligibility(product.attributes),
  };
}
