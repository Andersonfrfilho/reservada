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
  // The minimum is a pricing hint, not a refusal: a smaller party books the package at the package price (whole-house stays).
  readonly allowsSmallerParty?: boolean | undefined;
  readonly parkingSpots: number | null;
};

export type WeekdayPrice = { readonly weekdays: readonly number[]; readonly priceCents: number; readonly label: string };
export type CountRange = { readonly min: number; readonly max: number };
// Who the profile is for: adults and children counted inside a range (absent = any number), and a pet. When every profile of a
// package has a match, the profile is chosen from the party instead of by the guest.
export type ProfileMatch = { readonly adults?: CountRange | undefined; readonly children?: CountRange | undefined; readonly requiresPet?: boolean | undefined };
export type PriceProfile = { readonly key: string; readonly label: string; readonly priceCents: number; readonly match?: ProfileMatch | undefined };

// Price by who comes, all of it data: the base price for the base number of adults, the price of each adult past it (the Nth extra
// adult costs `extraAdults[N-1]`, beyond the list the last one), children (a flat amount for a given group, otherwise per child),
// babies and a pet. When present it replaces the automatic profiles.
export type CompositionChildRule = { readonly whenAdults: number; readonly upToChildren: number; readonly flatCents: number };
export type CompositionPricing = {
  readonly baseAdults: number;
  readonly baseCents: number;
  // Name of the base line ("Casal"); empty = just "2 adultos".
  readonly baseLabel?: string | undefined;
  readonly extraAdults: readonly { readonly cents: number }[];
  readonly childRules: readonly CompositionChildRule[];
  readonly childEachCents: number;
  readonly babyCents: number;
  readonly petCents: number;
};

export const HOLIDAY_ADJUSTMENT_KIND = { PERCENT: 'percent', NIGHT_CENTS: 'night_cents' } as const;
export type HolidayAdjustment =
  // Surcharge (or discount, when negative) over the night's price.
  | { readonly kind: typeof HOLIDAY_ADJUSTMENT_KIND.PERCENT; readonly percent: number }
  // A fixed price for the night, replacing the regular one.
  | { readonly kind: typeof HOLIDAY_ADJUSTMENT_KIND.NIGHT_CENTS; readonly cents: number };
// Price of holiday nights; the night before a holiday (eve) and the bridge day only when the package says so.
export type HolidayPricing = { readonly adjustment: HolidayAdjustment; readonly appliesToEve?: boolean | undefined; readonly appliesToBridge?: boolean | undefined };

export type PackagePricing = {
  readonly mode: PricingMode;
  readonly weekdayPrices: readonly WeekdayPrice[];
  readonly profiles: readonly PriceProfile[];
  readonly composition?: CompositionPricing | undefined;
  // Absent = holidays change nothing.
  readonly holiday?: HolidayPricing | undefined;
  // Absent = the company's deposit percent (booking rules).
  readonly depositPercent?: number | undefined;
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
  // True = the company's common photos are appended to the gallery on the public detail page.
  readonly includesCommonPhotos: boolean;
  // Only meaningful with includesCommonPhotos: absent = all of them, a list = just those (by photo id).
  readonly commonPhotoIds?: readonly string[] | undefined;
};

export type PackageDetails = {
  readonly booking: BookingRules;
  readonly pricing: PackagePricing;
  readonly content: PackageContent;
};
