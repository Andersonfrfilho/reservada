// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { integer, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import type { StoredBookingRules } from '@/shared/booking/bookingRules.schema';
import type { StoredHolidaySettings } from '@/shared/holidays/holidaySettings.schema';

export type BusinessHoursEntry = {
  readonly weekday: number;
  readonly opensAt: string;
  readonly closesAt: string;
};

export type BusinessException = {
  readonly date: string;
  readonly kind: 'closed' | 'special';
  readonly label: string;
  readonly intervals: readonly { readonly opensAt: string; readonly closesAt: string }[];
};

export type SocialLinks = {
  readonly instagram?: string | undefined;
  readonly facebook?: string | undefined;
  readonly tiktok?: string | undefined;
  readonly youtube?: string | undefined;
  readonly x?: string | undefined;
  readonly linkedin?: string | undefined;
  readonly google?: string | undefined;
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
  // The assistant's picture (the robot's persona); the welcome sticker is drawn from it when it exists.
  readonly assistantAvatarId?: string | undefined;
  // The assistant's cut-out figure (transparent), drawn peeking from behind the site's WhatsApp button.
  readonly assistantFigureId?: string | undefined;
};

// The robot's persona: the name it introduces itself with (`{{assistantName}}` in the robot texts).
// `isFabPeekEnabled`: the figure peeks from the WhatsApp button (unset = on whenever a figure exists).
export type AssistantSettings = { readonly name: string; readonly isFabPeekEnabled?: boolean | undefined };

// Who an in-house guest can call when the team is off: shown (WhatsApp link) when they ask for a person outside business hours. `phone` = BR digits.
export type OnCallContact = { readonly isEnabled: boolean; readonly phone: string; readonly label?: string | undefined };

// Colors the site applies on top of the product look; each one is optional and unset keeps the product value.
export type ThemeColors = {
  readonly primaryColor?: string | undefined;
  readonly accentColor?: string | undefined;
  readonly backgroundColor?: string | undefined;
  readonly surfaceColor?: string | undefined;
  readonly inkColor?: string | undefined;
  readonly lineColor?: string | undefined;
  readonly onPrimaryColor?: string | undefined;
};

// Company colors and font pair chosen in the panel; unset keeps the product look. The font pair id points at the closed catalog in modules/company.
// `dark` is the optional night palette (all five main colors set, or none); the logo option recolors an SVG/one-color logo with the page ink.
export type ThemeSettings = ThemeColors & { readonly fontPairId?: string | undefined; readonly dark?: ThemeColors | undefined; readonly isLogoFollowingTheme?: boolean | undefined };

// A palette the company wants to compare on the staging site; applying one copies its colors into the real theme.
export type ThemePreset = { readonly id: string; readonly label: string; readonly tokens: ThemeColors };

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

// `notice` is a highlighted line near the booking form (e.g. "our packages are weekend stays").
export type StayPresentation = { readonly checkIn: string; readonly checkOut: string; readonly breakfast: string; readonly notice?: string | undefined; readonly seasonNoticeDays?: number | undefined };

// Soft nature ambience on the site: off until the company turns it on, and the visitor still has to press play.
// isAnimated: the page also moves with the sound (petals/fireflies); a missing value means on.
// startsAutomatically: the site starts the sound softly at the visitor's first gesture (never before; a visitor who paused is left alone).
// audioId: the company's own ambient track (media store id); without it the site plays the generated sound.
export type AmbientSoundSettings = { readonly isEnabled: boolean; readonly isAnimated?: boolean | undefined; readonly isBirdsEnabled?: boolean | undefined; readonly startsAutomatically?: boolean | undefined; readonly audioId?: string | undefined };

// The events section of the landing, all from data: header, the spaces (two columns of cards), highlight bullets, the visit CTA and the packages heading.
export type EventSpacePresentation = {
  readonly hours: string;
  readonly eyebrow?: string | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly spaces?: readonly { readonly name: string; readonly description: string }[] | undefined;
  readonly highlights?: readonly { readonly icon?: string | undefined; readonly label: string }[] | undefined;
  readonly ctaLabel?: string | undefined;
  readonly ctaHelp?: string | undefined;
  readonly packagesTitle?: string | undefined;
  readonly isVisitRequestEnabled?: boolean | undefined;
};

// A landing page for one kind of customer (weddings, corporate...), served at /<slug>; every text is the company's own.
export type SiteSegmentSetting = {
  readonly id: string;
  readonly slug: string;
  readonly isEnabled: boolean;
  readonly title: string;
  readonly intro: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly packageIds: readonly string[];
  readonly imageId?: string | undefined;
};

// Title of the lodging list page (/produtos?tipo=hospedagem); empty keeps the product text.
export type LodgingPresentation = { readonly title: string };

// Section names the company chose; empty keeps the product text in the visitor's language.
export type NewsPresentation = { readonly title: string };
export type GalleryPresentation = { readonly title: string };

// Keys of the fixed payment-method catalog (labels and icons live in the site); empty list hides the footer block.
export const PAYMENT_METHOD_KEYS = ['pix', 'debit', 'credit', 'cash', 'bank-transfer', 'boleto'] as const;
export type PaymentMethodKey = (typeof PAYMENT_METHOD_KEYS)[number];

// "Nossa história" page of the site (spec 006): markdown body, edited in Painel > Site.
export type AboutPage = { readonly isEnabled: boolean; readonly title: string; readonly summary: string; readonly body: string };

// Text the owner wrote for a legal page (privacy, terms, data deletion), in markdown; `updatedOn` is the day it was saved (YYYY-MM-DD).
export type LegalPageOverride = { readonly body: string; readonly updatedOn: string };
export type LegalPageOverrides = { readonly privacy?: LegalPageOverride; readonly terms?: LegalPageOverride; readonly deletion?: LegalPageOverride };

// Pop-up shown once per visit on the table menu (/cardapio); edited in Painel > Site.
export type MenuNotice = { readonly isEnabled: boolean; readonly title: string; readonly message: string; readonly buttonLabel: string };

// Named periods of table-booking times (e.g. Almoço 11:00, 12:00); `weekdays` (0 = Sunday) empty or absent means every day.
export type TableSlotPeriod = { readonly label: string; readonly times: readonly string[]; readonly weekdays?: readonly number[] | undefined };
// `isPublicEnabled` false (default true): only hosted guests order meals; the site and the robot stop offering a table to visitors.
export type TableBookingSettings = { readonly slots: readonly TableSlotPeriod[]; readonly isPublicEnabled?: boolean | undefined };

export type SiteSettings = {
  readonly brand?: BrandMediaIds | undefined;
  readonly theme?: ThemeSettings | undefined;
  readonly themePresets?: readonly ThemePreset[] | undefined;
  // Per company: false hides the "Testar cores" switcher (the company already chose its themes); unset means on.
  readonly isThemeTesterEnabled?: boolean | undefined;
  readonly heroPhotoIds?: readonly string[] | undefined;
  readonly galleryPhotoIds?: readonly string[] | undefined;
  // Photos of the restaurant: its section and detail page on the site and the strip on the table menu (/cardapio).
  readonly restaurantPhotoIds?: readonly string[] | undefined;
  // Photos shared by every package that opts in (`details.content.includesCommonPhotos`): appended to the package gallery on the site.
  readonly commonPhotoIds?: readonly string[] | undefined;
  readonly socialLinks: SocialLinks;
  readonly metaPixelId: string;
  readonly googleTagId: string;
  // GTM container (GTM-XXXX): the alternative to the GA4 tag, loaded on the site only after the visitor accepts analytics cookies.
  readonly googleTagManagerId?: string | undefined;
  // Google Ads (AW-XXXX) and the conversion label of each site event (event name -> label); the tag is loaded only after the visitor accepts.
  readonly googleAdsId?: string | undefined;
  readonly googleAdsConversionLabels?: Readonly<Record<string, string>> | undefined;
  readonly tagline?: string | undefined;
  readonly cityLabel?: string | undefined;
  readonly regionLabel?: string | undefined;
  readonly restaurant?: RestaurantPresentation | undefined;
  readonly values?: readonly SiteValue[] | undefined;
  readonly heroHighlights?: readonly HeroHighlight[] | undefined;
  readonly stay?: StayPresentation | undefined;
  readonly eventSpace?: EventSpacePresentation | undefined;
  readonly segments?: readonly SiteSegmentSetting[] | undefined;
  readonly lodging?: LodgingPresentation | undefined;
  readonly news?: NewsPresentation | undefined;
  readonly gallery?: GalleryPresentation | undefined;
  readonly paymentMethods?: readonly PaymentMethodKey[] | undefined;
  readonly announcement: Announcement;
  readonly location?: SiteLocation | undefined;
  // Where the guest rates the stay; the review e-mail is sent only when it is set.
  readonly reviewUrl?: string | undefined;
  readonly about?: AboutPage | undefined;
  readonly ambientSound?: AmbientSoundSettings | undefined;
  readonly assistant?: AssistantSettings | undefined;
  readonly onCallContact?: OnCallContact | undefined;
  // Minutes a conversation may stop in the middle of a robot flow before it starts over; 0 = never; absent = 60.
  readonly flowTimeoutMinutes?: number | undefined;
  // When that time passes, the robot sends the closing text (free, only inside WhatsApp's 24 h window); absent = on.
  readonly flowTimeoutClosingEnabled?: boolean | undefined;
  readonly legalPages?: LegalPageOverrides | undefined;
  readonly menuNotice?: MenuNotice | undefined;
  readonly tableBooking?: TableBookingSettings | undefined;
  // `isEnabled` false (default true): no "Surpresa de boas-vindas" questions on the site, the robot, the guest area or the panel form.
  readonly welcomeSurprise?: { readonly isEnabled?: boolean | undefined } | undefined;
  // `isUndecidedAllowed` false (default true): the guest must pick a package, with no "Ainda não sei" option on the site and in the robot.
  readonly packageChoice?: { readonly isUndecidedAllowed?: boolean | undefined } | undefined;
  // Paying an advance dish order online (Pix or card) from the guest area (on unless the company turns it off; also needs the gateway ready).
  readonly orderPayment?: { readonly isEnabled?: boolean | undefined } | undefined;
  // The robot's chat on the site and in the guest area (off until the company turns it on).
  readonly siteChat?: { readonly isEnabled?: boolean | undefined } | undefined;
  // The guest connects their own Google Agenda in the guest area (spec 011; off until the company turns it on, and the deploy needs the Google provider).
  readonly guestGoogleCalendar?: { readonly isEnabled?: boolean | undefined } | undefined;
  // Post-sale messages on the Evolution lines (off until the company turns them on); per milestone: on/off, day offset and local time.
  readonly postSale?: {
    readonly isEnabled?: boolean | undefined;
    readonly returnCouponCode?: string | undefined;
    readonly milestones?: Readonly<Record<string, { readonly isEnabled?: boolean | undefined; readonly dayOffset?: number | undefined; readonly time?: string | undefined }>> | undefined;
  } | undefined;
  // Messages the platform sends to the guest by itself; each flag is on unless the company turned it off.
  readonly guestNotifications?: { readonly isSiteRequestWhatsAppEnabled?: boolean | undefined } | undefined;
  // How a guest proves a new phone: whatsapp-inbound (default, free), whatsapp-template or sms (off until configured).
  readonly phoneVerificationMethod?: string | undefined;
  // optional (default): the account card asks for e-mail and phone, nothing is blocked; required: actions that change data wait for both.
  readonly guestActivation?: 'optional' | 'required' | undefined;
  // Staff-only suggestion per star sign (key = ZodiacSign); a missing sign uses the default text.
  readonly birthdaySuggestions?: Readonly<Record<string, string>> | undefined;
  // Payment and booking rules of the paid pre-reservation; read through resolveBookingRules, which fills what is missing with the defaults.
  readonly bookingRules?: StoredBookingRules | undefined;
  // Which optional national holidays the company treats as holidays; read through resolveHolidaySettings.
  readonly holidaySettings?: StoredHolidaySettings | undefined;
};

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  name: varchar('name', { length: 160 }).notNull(),
  timezone: varchar('timezone', { length: 64 }).notNull().default('America/Sao_Paulo'),
  // Flat list of open intervals: a weekday may appear several times (lunch break = two entries).
  businessHours: jsonb('business_hours').$type<BusinessHoursEntry[]>().notNull().default([]),
  // Per-date overrides (closed, or special hours) that win over the weekly intervals.
  businessExceptions: jsonb('business_exceptions').$type<BusinessException[]>().notNull().default([]),
  siteSettings: jsonb('site_settings').$type<SiteSettings>().notNull(),
  // Guest self-service date change: allowed until this many days before check-in, and at most this many times per reservation.
  guestRescheduleMinDays: integer('guest_reschedule_min_days').notNull().default(2),
  guestRescheduleMaxChanges: integer('guest_reschedule_max_changes').notNull().default(2),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
