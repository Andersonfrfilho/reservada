// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure types and constants of a package's booking rules, pricing and content: shared by the API, the panel and the site
// (imported by relative path, no runtime dependency).

// Icons the site and the panel both draw: the panel's icon picker names (site sprite ids) plus the plain check.
export const AMENITY_ICONS = [
  'bed', 'utensils', 'coffee', 'sun', 'moon', 'flame', 'leaf', 'trees', 'mountain', 'tent', 'compass', 'map-pin', 'party', 'music',
  'gamepad', 'sparkles', 'star', 'heart', 'handshake', 'accessibility', 'paw', 'baby', 'users', 'user', 'wifi', 'car', 'snowflake',
  'shower', 'bath', 'droplet', 'fridge', 'key', 'home', 'camera', 'shield', 'bell', 'headset', 'phone', 'mail', 'clock', 'calendar',
  'briefcase', 'wallet', 'credit-card', 'receipt', 'check-circle',
] as const;
export type AmenityIcon = (typeof AMENITY_ICONS)[number];

export const PRICING_MODE = { FIXED: 'fixed', WEEKDAY: 'weekday', PROFILE: 'profile' } as const;
export type PricingMode = (typeof PRICING_MODE)[keyof typeof PRICING_MODE];

export type BookingRules = {
  // 0 = Sunday … 6 = Saturday; empty = any day.
  readonly startWeekdays: readonly number[];
  // Fixed length: nights of a stay, days of an event (null = the guest picks).
  readonly nights: number | null;
  readonly eventDays: number | null;
  readonly checkInTime: string | null;
  readonly checkOutTime: string | null;
  readonly eventStartTime: string | null;
  readonly eventEndTime: string | null;
  readonly minGuests: number | null;
  readonly maxGuests: number | null;
  readonly parkingSpots: number | null;
};

export type WeekdayPrice = { readonly weekdays: readonly number[]; readonly priceCents: number; readonly label: string };
export type CountRange = { readonly min: number; readonly max: number };
// Who the profile is for: adults and children counted inside a range (absent = any number), and a pet. When every profile of a
// package has a match, the profile is chosen from the party instead of by the guest.
export type ProfileMatch = { readonly adults?: CountRange | undefined; readonly children?: CountRange | undefined; readonly requiresPet?: boolean | undefined };
export type PriceProfile = { readonly key: string; readonly label: string; readonly priceCents: number; readonly match?: ProfileMatch | undefined };

export const EXTRA_PERSON_BASIS = { NEAREST_SMALLER: 'nearest-smaller' } as const;
// A party no profile takes is priced as the nearest smaller profile plus these amounts for each person beyond it (per stay, like the profile price).
// `babyCents` absent = a baby beyond the profile costs the same as a child.
export type ExtraPersonPricing = {
  readonly adultCents: number;
  readonly childCents: number;
  readonly babyCents?: number | undefined;
  readonly basedOn: (typeof EXTRA_PERSON_BASIS)[keyof typeof EXTRA_PERSON_BASIS];
};

export type PackagePricing = {
  readonly mode: PricingMode;
  readonly weekdayPrices: readonly WeekdayPrice[];
  readonly profiles: readonly PriceProfile[];
  readonly extraPerson?: ExtraPersonPricing | undefined;
};

export type PackageContent = {
  readonly amenities: readonly { readonly icon: AmenityIcon; readonly label: string }[];
  // The few items the package card shows as chips; empty = the first three amenities.
  readonly highlights: readonly { readonly icon: AmenityIcon; readonly label: string }[];
  readonly inclusions: readonly string[];
  readonly notes: readonly { readonly title: string; readonly text: string }[];
  readonly gallery: readonly string[];
  // The small label above the card title; empty = the category ("Evento", "Hospedagem"...).
  readonly tagLabel: string;
};

export type PackageDetails = {
  readonly booking: BookingRules;
  readonly pricing: PackagePricing;
  readonly content: PackageContent;
};
