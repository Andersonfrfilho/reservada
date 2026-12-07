// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Product } from '@adatechnology/catalog-contracts';
import type { CatalogModule } from '@adatechnology/catalog-module';

import { readIncludedSides, readIsSoldWithDish } from '@/shared/booking/menuSides';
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
  // How many side dishes the dish includes (attributes.includedSides); absent or 0 = none.
  readonly includedSides?: number | undefined;
  // A side dish only sold with a dish that includes sides (attributes.isSoldWithDish).
  readonly isSoldWithDish?: boolean | undefined;
  // How many people the dish serves (attributes.serves, 1-50); absent or 0 = not informed.
  readonly serves?: number | undefined;
};

export type MenuItemChanges = Partial<Omit<MenuItemInput, 'isAvailable'>>;

// `minimumAge` / `audience`: who may order it (attributes.orderEligibility), shown on the site and enforced when the order is placed.
export type MenuItemView = Omit<MenuItemInput, 'minimumAge' | 'audience' | 'accompaniments' | 'includedSides' | 'isSoldWithDish' | 'serves'> & {
  readonly id: string; readonly photoUrl: string | null; readonly minimumAge: number | null; readonly audience: OrderAudience; readonly accompaniments: string;
  readonly includedSides: number; readonly isSoldWithDish: boolean; readonly serves: number;
};

// Dishes are products of the "Cardápio" catalog (catalog-module): section = category, availability schedule =
// weekdays and serving hours, "out of stock" = paused. Edited in the panel by products-ui.
export class MenuItemsService {
  private readonly directory: CatalogDirectory;

  constructor(private readonly catalog: CatalogModule) {
    this.directory = new CatalogDirectory(catalog);
  }

  async list(params: { readonly tenantId: string; readonly onlyAvailable?: boolean }): Promise<MenuItemView[]> {
    const catalogId = await this.directory.catalogId({ tenantId: params.tenantId, name: CATALOG_NAME.MENU });
    const [products, sections] = await Promise.all([
      this.directory.products({ tenantId: params.tenantId, catalogId }), this.directory.sections({ tenantId: params.tenantId, catalogId }),
    ]);
    const items = products.map(toView).filter((item) => !params.onlyAvailable || item.isAvailable);
    return sortBySection({ items, sectionOrders: new Map(sections.map((section) => [section.name, section.sortOrder ?? 0])) });
  }

  // The configured order of the sections (Entradas, Pratos principais…): the first name gets 1, the next 2…; a name that is not a section is skipped.
  async setSectionOrder(params: { readonly tenantId: string; readonly names: readonly string[] }): Promise<void> {
    const catalogId = await this.directory.catalogId({ tenantId: params.tenantId, name: CATALOG_NAME.MENU });
    const sections = await this.directory.sections({ tenantId: params.tenantId, catalogId });
    for (const [index, name] of params.names.entries()) {
      const section = sections.find((candidate) => candidate.name === name.trim());
      if (section && section.sortOrder !== index + 1) await this.catalog.useCases.updateSection.execute({ companyId: params.tenantId, id: section.id, sortOrder: index + 1 });
    }
  }

  async create(params: { readonly tenantId: string; readonly input: MenuItemInput }): Promise<MenuItemView> {
    const { tenantId, input } = params;
    const catalogId = await this.directory.catalogId({ tenantId, name: CATALOG_NAME.MENU });
    const sectionId = await this.directory.sectionId({ tenantId, catalogId, name: input.category.trim() });
    const isEveryDay = input.weekdays.length === ALL_WEEKDAYS.length && !input.serveFrom && !input.serveUntil;
    const product = await this.catalog.useCases.createProduct.execute({
      companyId: tenantId, catalogId, sectionId, name: input.name.trim(), priceInCents: input.priceCents, sortOrder: input.position,
      ...(input.description ? { description: input.description } : {}),
      attributes: attributesOf({ eligibility: eligibilityOf(input), accompaniments: input.accompaniments, includedSides: input.includedSides ?? 0, isSoldWithDish: input.isSoldWithDish ?? false, serves: input.serves ?? 0 }),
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
      ...(changes.minimumAge === undefined && changes.audience === undefined && changes.accompaniments === undefined && changes.includedSides === undefined && changes.isSoldWithDish === undefined && changes.serves === undefined ? {} : {
        attributes: attributesOf({
          eligibility: eligibilityOf({ minimumAge: changes.minimumAge === undefined ? current.minimumAge : changes.minimumAge, audience: changes.audience ?? current.audience }),
          accompaniments: changes.accompaniments ?? current.accompaniments,
          includedSides: changes.includedSides ?? current.includedSides, isSoldWithDish: changes.isSoldWithDish ?? current.isSoldWithDish,
          serves: changes.serves ?? current.serves,
        }),
      }),
      availabilitySchedule: isEveryDay ? null : {
        weekdays: [...new Set(next.weekdays)].sort() as (0 | 1 | 2 | 3 | 4 | 5 | 6)[],
        ...(next.serveFrom ? { from: next.serveFrom } : {}), ...(next.serveUntil ? { until: next.serveUntil } : {}),
      },
    });
  }
}

// Sections follow their configured order (`sortOrder`); sections with the same order keep the order of their first dish. Dishes inside a section follow `position`.
export function sortBySection<TItem extends { readonly category: string; readonly position: number; readonly name: string }>(params: {
  readonly items: readonly TItem[]; readonly sectionOrders: ReadonlyMap<string, number>;
}): TItem[] {
  const firstPosition = new Map<string, number>();
  for (const item of params.items) firstPosition.set(item.category, Math.min(firstPosition.get(item.category) ?? item.position, item.position));
  const rank = (item: TItem): [number, number] => [params.sectionOrders.get(item.category) ?? 0, firstPosition.get(item.category) ?? 0];
  return [...params.items].sort((left, right) => {
    const [leftOrder, leftFirst] = rank(left);
    const [rightOrder, rightFirst] = rank(right);
    return leftOrder - rightOrder || leftFirst - rightFirst || left.category.localeCompare(right.category, 'pt-BR') || left.position - right.position || left.name.localeCompare(right.name, 'pt-BR');
  });
}

function eligibilityOf(input: { readonly minimumAge?: number | null | undefined; readonly audience?: OrderAudience | undefined }): OrderEligibility {
  return { minimumAge: input.minimumAge ?? undefined, audience: input.audience ?? ORDER_AUDIENCE.EVERYONE };
}

type AttributesParams = { readonly eligibility: OrderEligibility; readonly accompaniments: string | undefined; readonly includedSides: number; readonly isSoldWithDish: boolean; readonly serves: number };

function attributesOf(params: AttributesParams): Record<string, unknown> {
  const accompaniments = params.accompaniments?.trim() ?? '';
  return {
    ...toOrderEligibilityAttributes(params.eligibility), ...(accompaniments === '' ? {} : { accompaniments }),
    ...(params.includedSides > 0 ? { includedSides: params.includedSides } : {}), ...(params.isSoldWithDish ? { isSoldWithDish: true } : {}),
    ...(params.serves > 0 ? { serves: params.serves } : {}),
  };
}

function readAccompaniments(attributes: Product['attributes']): string {
  const value = attributes?.['accompaniments'];
  return typeof value === 'string' ? value.slice(0, MAXIMUM_ACCOMPANIMENTS) : '';
}

const MAXIMUM_SERVES = 50;

// The panel's attribute editor may save the number as text ("4").
function readServes(attributes: Product['attributes']): number {
  const raw = attributes?.['serves'];
  const value = typeof raw === 'string' ? Number(raw.trim()) : raw;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) return 0;
  return Math.min(value, MAXIMUM_SERVES);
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
    includedSides: readIncludedSides(product.attributes),
    isSoldWithDish: readIsSoldWithDish(product.attributes),
    serves: readServes(product.attributes),
  };
}
