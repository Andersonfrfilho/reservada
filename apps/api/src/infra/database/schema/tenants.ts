// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export type BusinessHoursEntry = {
  readonly weekday: number;
  readonly opensAt: string;
  readonly closesAt: string;
};

export type SocialLinks = {
  readonly instagram?: string | undefined;
  readonly facebook?: string | undefined;
  readonly tiktok?: string | undefined;
  readonly youtube?: string | undefined;
  readonly whatsapp?: string | undefined;
};

export type Announcement = {
  readonly isEnabled: boolean;
  readonly title: string;
  readonly message: string;
  readonly discountText: string;
  readonly conditions: string;
  readonly buttonLabel: string;
  readonly buttonUrl: string;
  readonly startsOn: string;
  readonly endsOn: string;
};

export type SiteLocation = {
  readonly latitude?: number | undefined;
  readonly longitude?: number | undefined;
  readonly mapsUrl?: string | undefined;
  readonly routeUrl: string;
};

export type BrandMediaIds = {
  readonly logoId?: string | undefined;
  readonly markId?: string | undefined;
  readonly lightId?: string | undefined;
  readonly faviconId?: string | undefined;
};

export type RestaurantPresentation = {
  readonly title: string;
  readonly headline: string;
  readonly summary: string;
  readonly hours: readonly string[];
  readonly highlights: readonly string[];
  readonly amenities: readonly string[];
  readonly openToVisitors: boolean;
};

export type SiteValue = { readonly icon?: string | undefined; readonly title: string; readonly text: string };

export type HeroHighlight = { readonly icon?: string | undefined; readonly label: string };

export type StayPresentation = { readonly checkIn: string; readonly checkOut: string; readonly breakfast: string };

export type EventSpacePresentation = { readonly hours: string };

export type SiteSettings = {
  readonly brand?: BrandMediaIds | undefined;
  readonly heroPhotoIds?: readonly string[] | undefined;
  readonly galleryPhotoIds?: readonly string[] | undefined;
  readonly socialLinks: SocialLinks;
  readonly metaPixelId: string;
  readonly googleTagId: string;
  readonly tagline?: string | undefined;
  readonly cityLabel?: string | undefined;
  readonly regionLabel?: string | undefined;
  readonly restaurant?: RestaurantPresentation | undefined;
  readonly values?: readonly SiteValue[] | undefined;
  readonly heroHighlights?: readonly HeroHighlight[] | undefined;
  readonly stay?: StayPresentation | undefined;
  readonly eventSpace?: EventSpacePresentation | undefined;
  readonly announcement: Announcement;
  readonly location?: SiteLocation | undefined;
};

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  name: varchar('name', { length: 160 }).notNull(),
  timezone: varchar('timezone', { length: 64 }).notNull().default('America/Sao_Paulo'),
  businessHours: jsonb('business_hours').$type<BusinessHoursEntry[]>().notNull().default([]),
  siteSettings: jsonb('site_settings').$type<SiteSettings>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
