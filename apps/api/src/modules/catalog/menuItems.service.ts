// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Product } from '@adatechnology/catalog-contracts';
import type { CatalogModule } from '@adatechnology/catalog-module';

import { ORDER_AUDIENCE, readOrderEligibility, toOrderEligibilityAttributes, type OrderAudience, type OrderEligibility } from '@/shared/booking/orderEligibility';
import { NotFoundError } from '@/shared/errors/AppError';

import { CATALOG_NAME, CatalogDirectory } from './catalogModule';

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const MAXIMUM_ACCOMPANIMENTS = 300;

export type MenuItemInput = {
  readonly category: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number;
  readonly isAvailable: boolean;
  readonly weekdays: number[];
  readonly serveFrom: string | null;
  readonly serveUntil: string | null;
  readonly position: number;
  // Who may order it; absent = everyone (stored in attributes.orderEligibility).
  readonly minimumAge?: number | null | undefined;
  readonly audience?: OrderAudience | undefined;
  // Side dishes served with it (attributes.accompaniments), up to 300 characters; absent = none.
  readonly accompaniments?: string | undefined;
};

export type MenuItemChanges = Partial<Omit<MenuItemInput, 'isAvailable'>>;

// `minimumAge` / `audience`: who may order it (attributes.orderEligibility), shown on the site and enforced when the order is placed.
export type MenuItemView = Omit<MenuItemInput, 'minimumAge' | 'audience' | 'accompaniments'> & { readonly id: string; readonly photoUrl: string | null; readonly minimumAge: number | null; readonly audience: OrderAudience; readonly accompaniments: string };

// Dishes are products of the "Cardápio" catalog (catalog-module): section = category, availability schedule =
// weekdays and serving hours, "out of stock" = paused. Edited in the panel by products-ui.
export class MenuItemsService {
  private readonly directory: CatalogDirectory;

  constructor(private readonly catalog: CatalogModule) {
    this.directory = new CatalogDirectory(catalog);
  }

  async list(params: { readonly tenantId: string; readonly onlyAvailable?: boolean }): Promise<MenuItemView[]> {
    const catalogId = await this.directory.catalogId({ tenantId: params.tenantId, name: CATALOG_NAME.MENU });
    const products = await this.directory.products({ tenantId: params.tenantId, catalogId });
    return products.map(toView)
      .filter((item) => !params.onlyAvailable || item.isAvailable)
      .sort((left, right) => left.position - right.position || left.name.localeCompare(right.name, 'pt-BR'));
  }

  async create(params: { readonly tenantId: string; readonly input: MenuItemInput }): Promise<MenuItemView> {
    const { tenantId, input } = params;
    const catalogId = await this.directory.catalogId({ tenantId, name: CATALOG_NAME.MENU });
    const sectionId = await this.directory.sectionId({ tenantId, catalogId, name: input.category.trim() });
    const isEveryDay = input.weekdays.length === ALL_WEEKDAYS.length && !input.serveFrom && !input.serveUntil;
    const product = await this.catalog.useCases.createProduct.execute({
      companyId: tenantId, catalogId, sectionId, name: input.name.trim(), priceInCents: input.priceCents, sortOrder: input.position,
      ...(input.description ? { description: input.description } : {}),
      attributes: attributesOf({ eligibility: eligibilityOf(input), accompaniments: input.accompaniments }),
      availabilitySchedule: isEveryDay ? null : {
        weekdays: [...new Set(input.weekdays)].sort() as (0 | 1 | 2 | 3 | 4 | 5 | 6)[],
        ...(input.serveFrom ? { from: input.serveFrom } : {}), ...(input.serveUntil ? { until: input.serveUntil } : {}),
      },
    });
    return toView({ ...product, sectionName: input.category.trim() });
  }

  async update(params: { readonly tenantId: string; readonly itemId: string; readonly changes: MenuItemChanges }): Promise<void> {
    const { tenantId, changes } = params;
    const current = (await this.list({ tenantId })).find((item) => item.id === params.itemId);
    if (!current) throw new NotFoundError('Prato');
    const next = { ...current, ...changes };
    const catalogId = await this.directory.catalogId({ tenantId, name: CATALOG_NAME.MENU });
    const sectionId = changes.category === undefined || changes.category.trim() === current.category
      ? undefined : await this.directory.sectionId({ tenantId, catalogId, name: changes.category.trim() });
    const isEveryDay = next.weekdays.length === ALL_WEEKDAYS.length && !next.serveFrom && !next.serveUntil;
    await this.catalog.useCases.updateProduct.execute({
      companyId: tenantId, id: current.id, name: next.name.trim(), priceInCents: next.priceCents, sortOrder: next.position,
      ...(sectionId === undefined ? {} : { sectionId }),
      ...(changes.description === undefined ? {} : { description: changes.description }),
      ...(changes.minimumAge === undefined && changes.audience === undefined && changes.accompaniments === undefined ? {} : {
        attributes: attributesOf({
          eligibility: eligibilityOf({ minimumAge: changes.minimumAge === undefined ? current.minimumAge : changes.minimumAge, audience: changes.audience ?? current.audience }),
          accompaniments: changes.accompaniments ?? current.accompaniments,
        }),
      }),
      availabilitySchedule: isEveryDay ? null : {
        weekdays: [...new Set(next.weekdays)].sort() as (0 | 1 | 2 | 3 | 4 | 5 | 6)[],
        ...(next.serveFrom ? { from: next.serveFrom } : {}), ...(next.serveUntil ? { until: next.serveUntil } : {}),
      },
    });
  }
}

function eligibilityOf(input: { readonly minimumAge?: number | null | undefined; readonly audience?: OrderAudience | undefined }): OrderEligibility {
  return { minimumAge: input.minimumAge ?? undefined, audience: input.audience ?? ORDER_AUDIENCE.EVERYONE };
}

function attributesOf(params: { readonly eligibility: OrderEligibility; readonly accompaniments: string | undefined }): Record<string, unknown> {
  const accompaniments = params.accompaniments?.trim() ?? '';
  return { ...toOrderEligibilityAttributes(params.eligibility), ...(accompaniments === '' ? {} : { accompaniments }) };
}

function readAccompaniments(attributes: Product['attributes']): string {
  const value = attributes?.['accompaniments'];
  return typeof value === 'string' ? value.slice(0, MAXIMUM_ACCOMPANIMENTS) : '';
}

function toView(product: Product): MenuItemView {
  const schedule = product.availabilitySchedule;
  const eligibility = readOrderEligibility(product.attributes);
  return {
    id: product.id,
    category: product.sectionName ?? '',
    name: product.name,
    description: product.description ?? '',
    priceCents: product.priceInCents ?? 0,
    isAvailable: product.active && product.availability !== 'out of stock',
    weekdays: schedule ? [...schedule.weekdays] : ALL_WEEKDAYS,
    serveFrom: schedule?.from ?? null,
    serveUntil: schedule?.until ?? null,
    position: product.sortOrder,
    photoUrl: product.imageUrl,
    minimumAge: eligibility.minimumAge ?? null,
    audience: eligibility.audience,
    accompaniments: readAccompaniments(product.attributes),
  };
}
