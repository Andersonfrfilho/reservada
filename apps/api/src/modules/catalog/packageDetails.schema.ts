// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { createLogger } from '@/shared/logging/logger';
import { AMENITY_ICONS, HOLIDAY_ADJUSTMENT_KIND, PRICING_MODE, type PackageDetails } from '@/shared/booking/packageDetails.types';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const KEY_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAXIMUM_LENGTH_DAYS = 30;
const MAXIMUM_GUESTS = 10_000;
const MAXIMUM_PRICE_CENTS = 100_000_000;

const weekdaySchema = z.number().int().min(0).max(6);
const weekdaysSchema = z.array(weekdaySchema).max(7).transform((days) => [...new Set(days)].sort((left, right) => left - right));
const timeSchema = z.string().regex(TIME_PATTERN, 'Use HH:MM').nullable().default(null);
const countSchema = (maximum: number) => z.number().int().min(1).max(maximum).nullable().default(null);
const priceSchema = z.number().int().min(0).max(MAXIMUM_PRICE_CENTS);
const imageUrlSchema = z.string().trim().max(500).regex(/^(\/|https:\/\/)/, 'Use uma foto enviada pelo painel');

export const bookingRulesSchema = z.object({
  startWeekdays: weekdaysSchema.default([]),
  nights: countSchema(MAXIMUM_LENGTH_DAYS),
  eventDays: countSchema(MAXIMUM_LENGTH_DAYS),
  checkInTime: timeSchema, checkOutTime: timeSchema,
  eventStartTime: timeSchema, eventEndTime: timeSchema,
  minGuests: countSchema(MAXIMUM_GUESTS), maxGuests: countSchema(MAXIMUM_GUESTS),
  parkingSpots: countSchema(MAXIMUM_GUESTS),
  allowsSmallerParty: z.boolean().default(false),
}).refine((rules) => rules.minGuests === null || rules.maxGuests === null || rules.minGuests <= rules.maxGuests, {
  message: 'O mínimo de pessoas passa do máximo', path: ['minGuests'],
});

const MAXIMUM_PARTY_COUNT = 100;
const rangeSchema = z.object({ min: z.number().int().min(0).max(MAXIMUM_PARTY_COUNT), max: z.number().int().min(0).max(MAXIMUM_PARTY_COUNT) })
  .refine((range) => range.min <= range.max, 'O mínimo passa do máximo');
// A match without any rule is no match: the profile stays a manual option.
const matchSchema = z.object({ adults: rangeSchema.optional(), children: rangeSchema.optional(), requiresPet: z.boolean().optional() })
  .transform((match) => (match.adults === undefined && match.children === undefined && match.requiresPet !== true ? undefined : match));

const compositionSchema = z.object({
  baseAdults: z.number().int().min(1).max(MAXIMUM_GUESTS),
  baseCents: priceSchema,
  baseLabel: z.string().trim().max(40).optional(),
  extraAdults: z.array(z.object({ cents: priceSchema })).max(20).default([]),
  childRules: z.array(z.object({ whenAdults: z.number().int().min(1).max(MAXIMUM_GUESTS), upToChildren: z.number().int().min(1).max(MAXIMUM_GUESTS), flatCents: priceSchema })).max(10).default([]),
  childEachCents: priceSchema.default(0),
  babyCents: priceSchema.default(0),
  petCents: priceSchema.default(0),
});

const holidayPricingSchema = z.object({
  adjustment: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal(HOLIDAY_ADJUSTMENT_KIND.PERCENT), percent: z.number().int().min(0, 'A regra de feriado só aumenta o preço; desconto por data é oferta').max(500, 'O acréscimo máximo é 500%') }),
    z.object({ kind: z.literal(HOLIDAY_ADJUSTMENT_KIND.NIGHT_CENTS), cents: priceSchema.min(1, 'Informe um valor maior que zero') }),
  ]),
  appliesToEve: z.boolean().optional(),
  appliesToBridge: z.boolean().optional(),
});

export const pricingSchema = z.object({
  mode: z.enum([PRICING_MODE.FIXED, PRICING_MODE.WEEKDAY, PRICING_MODE.PROFILE]).default(PRICING_MODE.FIXED),
  weekdayPrices: z.array(z.object({ weekdays: weekdaysSchema.refine((days) => days.length > 0, 'Escolha ao menos um dia'), priceCents: priceSchema, label: z.string().trim().max(60).default('') })).max(7).default([]),
  composition: compositionSchema.optional(),
  holiday: holidayPricingSchema.optional(),
  depositPercent: z.number().int().min(1, 'O sinal mínimo é 1%').max(100, 'O sinal máximo é 100%').optional(),
  profiles: z.array(z.object({ key: z.string().max(40).regex(KEY_PATTERN, 'Use minúsculas, números e hífen'), label: z.string().trim().min(1).max(60), priceCents: priceSchema, match: matchSchema.optional() })).max(8).default([]),
}).refine((pricing) => pricing.mode !== PRICING_MODE.WEEKDAY || pricing.weekdayPrices.length > 0, { message: 'Informe o preço por dia da semana', path: ['weekdayPrices'] })
  .refine((pricing) => pricing.mode !== PRICING_MODE.PROFILE || pricing.profiles.length > 0 || pricing.composition !== undefined, { message: 'Informe ao menos um perfil', path: ['profiles'] })
  .refine((pricing) => pricing.profiles.every((profile) => profile.match !== undefined) || pricing.profiles.every((profile) => profile.match === undefined), { message: 'Defina a composição em todos os perfis, ou em nenhum', path: ['profiles'] })
  .refine((pricing) => new Set(pricing.profiles.map((profile) => profile.key)).size === pricing.profiles.length, { message: 'Perfis com a mesma chave', path: ['profiles'] })
  .refine((pricing) => {
    const days = pricing.weekdayPrices.flatMap((band) => band.weekdays);
    return new Set(days).size === days.length;
  }, { message: 'Um dia da semana aparece em duas faixas de preço', path: ['weekdayPrices'] });

const amenitySchema = z.object({ icon: z.enum(AMENITY_ICONS).default('check-circle'), label: z.string().trim().min(1).max(120) });

export const contentSchema = z.object({
  amenities: z.array(amenitySchema).max(40).default([]),
  highlights: z.array(amenitySchema).max(6).default([]),
  inclusions: z.array(z.string().trim().min(1).max(400)).max(40).default([]),
  notes: z.array(z.object({ title: z.string().trim().max(80).default(''), text: z.string().trim().min(1).max(1000) })).max(10).default([]),
  // Declared before the gallery: the pack importer compares the serialized details, and the pack side puts the gallery last.
  tagLabel: z.string().trim().max(40).default(''),
  // The company's common photos (Site > Fotos) follow the package's own gallery on the site.
  includesCommonPhotos: z.boolean().default(false),
  // Absent = every common photo; a list = only those. Ids of removed photos are ignored by the site.
  commonPhotoIds: z.array(z.string().uuid()).max(200).optional(),
  gallery: z.array(imageUrlSchema).max(24).default([]),
});

export const packageDetailsSchema = z.object({
  booking: bookingRulesSchema.prefault({}),
  pricing: pricingSchema.prefault({}),
  content: contentSchema.prefault({}),
});

export type PackageDetailsInput = z.input<typeof packageDetailsSchema>;

// The schema output must stay assignable to the shared type the fronts read.
export const EMPTY_PACKAGE_DETAILS: PackageDetails = packageDetailsSchema.parse({});

export function parsePackageDetails(value: unknown): PackageDetails {
  return packageDetailsSchema.parse(value);
}

const logger = createLogger('package-details');
let hasLoggedLegacyHolidayDiscount = false;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Packages stored before the holiday rule got a 0% floor may carry a negative percent: read it as 0%, never as "no rules".
function clampLegacyHolidayDiscount(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value['pricing'])) return value;
  const holiday = value['pricing']['holiday'];
  if (!isRecord(holiday) || !isRecord(holiday['adjustment'])) return value;
  const adjustment = holiday['adjustment'];
  if (adjustment['kind'] !== HOLIDAY_ADJUSTMENT_KIND.PERCENT || typeof adjustment['percent'] !== 'number' || adjustment['percent'] >= 0) return value;
  if (!hasLoggedLegacyHolidayDiscount) {
    hasLoggedLegacyHolidayDiscount = true;
    logger.warn('stored holiday rule had a negative percent; read as 0%');
  }
  return { ...value, pricing: { ...value['pricing'], holiday: { ...holiday, adjustment: { ...adjustment, percent: 0 } } } };
}

// Stored data is trusted only after parsing: a hand-edited attribute that no longer validates reads as "no rules".
export function readPackageDetails(value: unknown): PackageDetails {
  const parsed = packageDetailsSchema.safeParse(clampLegacyHolidayDiscount(value ?? {}));
  return parsed.success ? parsed.data : EMPTY_PACKAGE_DETAILS;
}
