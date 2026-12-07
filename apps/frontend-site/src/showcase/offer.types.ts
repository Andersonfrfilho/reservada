// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageCategory, PackageDetails } from '../api/types';
import { t } from '../i18n/messages';

export type OfferKind = 'lodging' | 'event' | 'restaurant';

// `topic` names a condition (the note's title) so the same condition written in several packages is recognised as one.
export type OfferItem = { readonly icon: string; readonly label: string; readonly tip?: string; readonly topic?: string; readonly capacity?: number };

// `cents` set = a real price: the site shows it with the visitor-currency approximation (`Price`); `value` is the text without it.
export type OfferPrice = { readonly label: string; readonly value: string; readonly note: string; readonly cents?: number };

export type OfferPhoto = { readonly src: string; readonly alt: string; readonly label: string };

export type OfferMenuItem = { readonly id: string; readonly name: string; readonly description: string; readonly priceCents: number; readonly photoUrl: string | null; readonly accompaniments: string;
  readonly includedSides: number; readonly isSoldWithDish: boolean; readonly serves: number;
};

export type OfferMenuSection = { readonly name: string; readonly items: readonly OfferMenuItem[] };

// Same shape the prototype renders (offer cards), filled from the catalog.
export type Offer = {
  readonly id: string;
  readonly kind: OfferKind;
  readonly packageCategory: PackageCategory | undefined;
  readonly title: string;
  readonly eyebrow: string;
  readonly isWholeHouse: boolean;
  readonly summary: string;
  readonly capacity: number;
  readonly isPerNight: boolean;
  readonly pills: readonly OfferItem[];
  readonly prices: readonly OfferPrice[];
  readonly priceCents: number | undefined;
  readonly amenities: readonly OfferItem[];
  readonly included: readonly OfferItem[];
  readonly schedule: readonly OfferItem[];
  readonly rules: readonly OfferItem[];
  readonly photos: readonly OfferPhoto[];
  readonly menuSections?: readonly OfferMenuSection[];
  // Package rules (spec 006): allowed start days, fixed length, prices by profile or weekday. Absent on the restaurant.
  readonly details?: PackageDetails;
  readonly holdsCheckoutDay?: boolean;
};

// `label` is a getter: it is translated when a screen reads it, not when the module loads.
export const CATALOG_TYPES = [
  { id: 'hospedagem', get label(): string { return t('catalog.types.lodging'); }, icon: 'bed', kind: 'lodging' },
  { id: 'eventos', get label(): string { return t('catalog.types.events'); }, icon: 'glasses-toast', kind: 'event' },
  { id: 'restaurante', get label(): string { return t('catalog.types.restaurant'); }, icon: 'utensils', kind: 'restaurant' },
] as const;

export type CatalogType = (typeof CATALOG_TYPES)[number];
