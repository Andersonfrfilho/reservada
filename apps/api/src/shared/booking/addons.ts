// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure (imports only the options file): the API, the panel and the site share this file.
import { translateBookingPortuguese, type BookingTranslate } from './bookingText';
import type { OrderEligibility } from './orderEligibility';

import type { OccasionKind } from './welcomeOptions';

export const ADDON_CATEGORIES = ['lodging', 'event'] as const;
export type AddonCategory = (typeof ADDON_CATEGORIES)[number];

export const DEFAULT_ADDON_PRICE_NOTE = 'Valor sob consulta';
export const MAXIMUM_ADDON_ITEMS = 12;
export const MAXIMUM_ADDON_NOTICE_DAYS = 60;
export const MAXIMUM_ADDONS_PER_RESERVATION = 20;

// Where and when an optional extra is offered. Empty `occasionKinds` = offered whatever the occasion; empty `packageIds` = every package of its categories.
export type AddonRules = {
  readonly occasionKinds: readonly OccasionKind[];
  readonly categories: readonly AddonCategory[];
  readonly packageIds: readonly string[];
  readonly minimumNoticeDays: number | null;
  readonly items: readonly string[];
};

export const DEFAULT_ADDON_RULES: AddonRules = { occasionKinds: [], categories: ['lodging'], packageIds: [], minimumNoticeDays: null, items: [] };

// An optional extra sold with a stay: a product of the "Opcionais" catalog, its group = the catalog section. Price null = on request.
export type AddonView = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly groupName: string;
  readonly groupPosition: number;
  readonly position: number;
  readonly priceCents: number | null;
  readonly priceNote: string;
  readonly photoUrl: string | null;
  readonly isPaused: boolean;
  readonly rules: AddonRules;
  // Who may take it (minimum age); kept in the product attributes next to the rules.
  readonly eligibility: OrderEligibility;
};

export type AddonTarget = {
  readonly category: string;
  readonly packageId?: string | null | undefined;
  readonly occasionKind?: string | null | undefined;
};

export function isAddonApplicable(addon: Pick<AddonView, 'rules'> & { readonly isPaused?: boolean | undefined }, target: AddonTarget): boolean {
  if (addon.isPaused === true) return false;
  const { rules } = addon;
  if (!rules.categories.includes(target.category as AddonCategory)) return false;
  if (rules.packageIds.length > 0 && !rules.packageIds.includes(target.packageId ?? '')) return false;
  if (rules.occasionKinds.length === 0) return true;
  return target.occasionKind !== null && target.occasionKind !== undefined && rules.occasionKinds.includes(target.occasionKind as OccasionKind);
}

export function describeAddonPrice(addon: Pick<AddonView, 'priceCents' | 'priceNote'>, translate: BookingTranslate = translateBookingPortuguese): string {
  if (addon.priceCents === null) return addon.priceNote.trim() || translate('stay.form.addonPriceOnRequest');
  const reais = (addon.priceCents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `R$ ${reais}`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// True when the arrival is closer than the company needs to prepare it (today = the company's local date).
export function isAddonNoticeTooShort(params: { readonly rules: Pick<AddonRules, 'minimumNoticeDays'>; readonly checkIn: string; readonly today: string }): boolean {
  const { rules, checkIn, today } = params;
  if (rules.minimumNoticeDays === null || checkIn === '' || today === '') return false;
  return daysBetween(today, checkIn) < rules.minimumNoticeDays;
}

export function addonNoticeMessage(minimumNoticeDays: number, translate: BookingTranslate = translateBookingPortuguese): string {
  return translate('stay.form.addonNoticeTooShort', { days: minimumNoticeDays });
}

// Groups in the order the company set (group position, then name), add-ons inside by position.
export function groupAddons<TAddon extends Pick<AddonView, 'groupName' | 'groupPosition' | 'position' | 'name'>>(addons: readonly TAddon[]): { readonly groupName: string; readonly addons: TAddon[] }[] {
  const groups = new Map<string, { groupName: string; position: number; addons: TAddon[] }>();
  for (const addon of addons) {
    const group = groups.get(addon.groupName) ?? { groupName: addon.groupName, position: addon.groupPosition, addons: [] };
    group.addons.push(addon);
    groups.set(addon.groupName, group);
  }
  return [...groups.values()]
    .sort((left, right) => left.position - right.position || left.groupName.localeCompare(right.groupName, 'pt-BR'))
    .map((group) => ({ groupName: group.groupName, addons: group.addons.sort((left, right) => left.position - right.position || left.name.localeCompare(right.name, 'pt-BR')) }));
}
