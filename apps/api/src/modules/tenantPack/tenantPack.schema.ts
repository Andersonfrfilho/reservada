// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { MENU_OPTION_ACTIONS } from '@/modules/bot/shared/menuActions.constant';
import { STICKER_MODE, STICKER_STYLE } from '@/modules/bot/welcomeSticker/welcomeSticker.constant';
import { addonRulesSchema } from '@/modules/catalog/addonRules.schema';
import { PACKAGE_SECTION } from '@/modules/catalog/catalogModule';
import { bookingRulesSchema, contentSchema, pricingSchema } from '@/modules/catalog/packageDetails.schema';
import { EDITABLE_BOT_TEXT_KEYS } from '@/modules/notification/templateDefinitions';
import { businessEntriesSchema } from '@/modules/tenants/shared/businessSchedule.schema';
import { campaignPackSchema } from '@/modules/campaigns/campaignPack.schema';
import { darkThemeSchema } from '@/modules/company/themePresets';
import { suggestionConditionsSchema } from '@/modules/suggestions/suggestionRule.schema';
import { MAXIMUM_SUGGESTION_NOTE } from '@/shared/booking/profileSuggestions';
import { packSegmentsSchema } from '@/modules/tenants/shared/siteSegments';
import { ambientSoundSchema, siteSettingsSchema } from '@/modules/tenants/tenants.routes';

import { packLocaleTextsSchema, packTranslationsSchema } from './tenantPack.translationsSchema';
import { blockedDatesPackSchema, seasonsPackSchema, staffDaysOffPackSchema } from './tenantPack.stayRulesSchema';

export const TENANT_PACK_FORMAT = 'tenant-pack/v1';
export const PUBLIC_BASE_URL_PLACEHOLDER = '{{PUBLIC_BASE_URL}}';

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const filePathSchema = z.string().trim().min(1).max(200);
const weekdaySchema = z.number().int().min(0).max(6);
const businessHoursSchema = businessEntriesSchema;

const menuOptionSchema = z.object({
  title: z.string().trim().min(1).max(24), description: z.string().trim().max(72).default(''),
  action: z.enum(MENU_OPTION_ACTIONS), replyText: z.string().trim().max(1024).default(''),
  position: z.number().int().min(0), isPaused: z.boolean().default(false),
});

// The first unit is the headquarters and the only one used today; the others are kept in the format for the branches spec.
const unitSchema = z.object({
  name: z.string().trim().min(1).max(160), address: z.string().trim().max(300).optional(),
  whatsapp: z.string().trim().max(300).optional(), businessHours: businessHoursSchema.optional(),
  location: siteSettingsSchema.shape.location,
});

// Bookable spaces ("Unidades" in the panel, spec 006): the packages name the ones they occupy by key.
const resourceSchema = z.object({ key: z.string().max(80).regex(SLUG_PATTERN, 'Use minúsculas, números e hífen'), name: z.string().trim().min(1).max(160) });

// Where the company's own ambient track lives in the pack (brand/ or audio/); the importer stores it in the media store and keeps only its id.
const audioFileSchema = z.string().trim().min(1).max(200).regex(/^(brand|audio)\/[^\\]+$/, 'Use um caminho em brand/ ou audio/').refine((path) => !path.includes('..'), 'Caminho inválido');
const packSiteSettingsSchema = siteSettingsSchema.extend({ segments: packSegmentsSchema.optional(), ambientSound: ambientSoundSchema.extend({ audioFile: audioFileSchema.optional() }).optional() });

export const tenantFileSchema = z.object({
  format: z.literal(TENANT_PACK_FORMAT),
  slug: z.string().max(80).regex(SLUG_PATTERN, 'Use minúsculas, números e hífen'),
  name: z.string().trim().min(1).max(160),
  timezone: z.string().refine((value) => Intl.supportedValuesOf('timeZone').includes(value) || value === 'UTC', 'Fuso horário desconhecido').default('America/Sao_Paulo'),
  businessHours: businessHoursSchema.default([]),
  siteSettings: packSiteSettingsSchema,
  // Coupon campaign (the "desconto especial" of the site); created from the pack only while the company has none, the panel owns it afterwards.
  campaign: campaignPackSchema.optional(),
  // Palette (id of one of siteSettings.themePresets) that becomes the real theme, only while the company has no theme saved.
  defaultThemePresetId: z.string().trim().min(1).max(40).optional(),
  // Palette the pack imposes as the light theme on every import, even over a saved one (dark palette, fonts and logo option are kept).
  themePresetId: z.string().trim().min(1).max(40).optional(),
  // When set, the logo/mark is drawn in the theme color (single-color logos only).
  isLogoFollowingTheme: z.boolean().optional(),
  // The night palette: id of a dark palette in siteSettings.themePresets, or the five colors written out; applied only while the company has no dark palette saved.
  defaultDarkThemePresetId: z.string().trim().min(1).max(40).optional(),
  defaultDarkTheme: darkThemeSchema.optional(),
  menuOptions: z.array(menuOptionSchema).default([]),
  // The order of the /cardapio sections (section names as in menuItems.json); absent = the order the categories first appear in menuItems.json.
  menuSectionOrder: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  // The welcome sticker look and sending mode; absent = whatever the company has (or the product default).
  welcomeSticker: z.object({ style: z.nativeEnum(STICKER_STYLE).optional(), sendMode: z.nativeEnum(STICKER_MODE).optional(), isEnabled: z.boolean().optional() }).optional(),
  // The site texts in other languages ({ en | es | zh-CN: { <site path>: text | list } }); a language present replaces the company's, a language left out is not touched.
  siteTranslations: packTranslationsSchema.optional(),
  // Legacy single example post (always a draft); new packs list posts in news.json.
  newsPost: z.object({
    slug: z.string().regex(SLUG_PATTERN), title: z.string().min(1), excerpt: z.string().min(1), body: z.string().min(1),
    tags: z.array(z.string()).default([]), authorName: z.string().min(1),
  }).optional(),
  brand: z.object({ logo: filePathSchema.optional(), mark: filePathSchema.optional(), light: filePathSchema.optional(), favicon: filePathSchema.optional(), assistantAvatar: filePathSchema.optional(), assistantFigure: filePathSchema.optional() }).default({}),
  photos: z.object({ hero: z.array(filePathSchema).max(5).default([]), gallery: z.array(filePathSchema).max(24).default([]), restaurant: z.array(filePathSchema).max(12).default([]), common: z.array(filePathSchema).max(24).default([]) }).default({ hero: [], gallery: [], restaurant: [], common: [] }),
  units: z.array(unitSchema).default([]),
  resources: z.array(resourceSchema).max(100).default([]),
  // Company calendar (Painel > Calendário e temporadas): idempotent by name (season), label (day off) and label + first day (blocked date).
  seasons: seasonsPackSchema,
  staffDaysOff: staffDaysOffPackSchema,
  blockedDates: blockedDatesPackSchema,
}).refine((tenant) => tenant.defaultDarkThemePresetId === undefined || (tenant.siteSettings.themePresets ?? []).some((preset) => preset.id === tenant.defaultDarkThemePresetId), {
  message: 'defaultDarkThemePresetId precisa ser o id de uma paleta de siteSettings.themePresets', path: ['defaultDarkThemePresetId'],
}).refine((tenant) => tenant.defaultDarkThemePresetId === undefined || tenant.defaultDarkTheme === undefined, {
  message: 'Use defaultDarkThemePresetId ou defaultDarkTheme, não os dois', path: ['defaultDarkTheme'],
}).refine((tenant) => tenant.themePresetId === undefined || (tenant.siteSettings.themePresets ?? []).some((preset) => preset.id === tenant.themePresetId), {
  message: 'themePresetId precisa ser o id de uma paleta de siteSettings.themePresets', path: ['themePresetId'],
}).refine((tenant) => tenant.defaultThemePresetId === undefined || (tenant.siteSettings.themePresets ?? []).some((preset) => preset.id === tenant.defaultThemePresetId), {
  message: 'defaultThemePresetId precisa ser o id de uma paleta de siteSettings.themePresets', path: ['defaultThemePresetId'],
});

// The package details of the pack: the gallery names files of the pack (photos/…) instead of uploaded URLs.
const packageDetailsFileSchema = z.object({
  booking: bookingRulesSchema.prefault({}),
  pricing: pricingSchema.prefault({}),
  content: contentSchema.omit({ gallery: true }).extend({ galleryFiles: z.array(filePathSchema).max(24).default([]) }).prefault({}),
});

export const packageFileSchema = z.array(z.object({
  category: z.enum(Object.keys(PACKAGE_SECTION) as [keyof typeof PACKAGE_SECTION, ...(keyof typeof PACKAGE_SECTION)[]]),
  name: z.string().trim().min(1).max(160), priceCents: z.number().int().min(0).nullable(),
  priceNote: z.string().default(''), includes: z.string().default(''), capacity: z.string().default(''), notes: z.string().default(''),
  position: z.number().int().min(0).default(0), isPaused: z.boolean().default(false),
  description: z.string().optional(), amenities: z.string().optional(), photoFile: filePathSchema.optional(),
  details: packageDetailsFileSchema.optional(),
  resources: z.array(z.string().regex(SLUG_PATTERN)).max(50).default([]),
  holdsCheckoutDay: z.boolean().default(false),
  // Names the package had before: a renamed package keeps its id (and its reservations) instead of becoming a new one.
  formerNames: z.array(z.string().trim().min(1).max(160)).max(10).default([]),
  translations: packTranslationsSchema.optional(),
}));

// Optional extras ("Opcionais"): the groups are the company's own (name and order), each add-on sits in one; the packages it attaches to are named
// (empty = every package of its categories). No fixed group list lives in the code.
export const addonFileSchema = z.object({
  groups: z.array(z.object({ name: z.string().trim().min(1).max(80), position: z.number().int().min(0).default(0) })).max(30).default([]),
  addons: z.array(z.object({
    group: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(160), description: z.string().trim().max(800).default(''),
    priceCents: z.number().int().min(0).nullable().default(null), priceNote: z.string().trim().max(120).default(''),
    position: z.number().int().min(0).default(0), isPaused: z.boolean().default(false),
    occasionKinds: addonRulesSchema.shape.occasionKinds, categories: addonRulesSchema.shape.categories, minimumNoticeDays: addonRulesSchema.shape.minimumNoticeDays,
    items: addonRulesSchema.shape.items,
    // Who may order it (attributes.orderEligibility); absent = everyone.
    minimumAge: z.number().int().min(1).max(21).nullable().optional(), audience: z.enum(['everyone', 'staying_guests']).optional(),
    packageNames: z.array(z.string().trim().min(1).max(160)).max(100).default([]),
    translations: packTranslationsSchema.optional(),
  })).max(200).default([]),
});

// "If the guest looks like X, suggest Y" rules. Packages and the add-on are named (ids differ per deploy); a coupon campaign is not portable, so the pack offers add-ons and staff notes.
export const suggestionRuleFileSchema = z.array(z.object({
  name: z.string().trim().min(2).max(120),
  conditions: suggestionConditionsSchema.omit({ packageIds: true }).extend({ packageNames: z.array(z.string().trim().min(1).max(160)).max(100).optional() }).default({}),
  actionKind: z.enum(['addon', 'note']),
  addonName: z.string().trim().min(1).max(160).optional(),
  note: z.string().trim().max(MAXIMUM_SUGGESTION_NOTE).default(''),
  showToGuest: z.boolean().default(false),
  isActive: z.boolean().default(true),
})).max(100).superRefine((rules, context) => {
  rules.forEach((rule, index) => {
    if (rule.actionKind === 'addon' && !rule.addonName) context.addIssue({ code: 'custom', path: [index, 'addonName'], message: 'Informe o opcional' });
    if (rule.actionKind === 'note' && (rule.note === '' || rule.showToGuest)) context.addIssue({ code: 'custom', path: [index, 'note'], message: 'Anotação da equipe precisa de texto e não vai ao hóspede' });
  });
});

export const menuItemFileSchema = z.array(z.object({
  category: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(160), description: z.string().default(''),
  priceCents: z.number().int().min(0), position: z.number().int().min(0).default(0),
  weekdays: z.array(weekdaySchema).default(ALL_WEEKDAYS),
  serveFrom: z.string().regex(TIME_PATTERN).nullable().default(null), serveUntil: z.string().regex(TIME_PATTERN).nullable().default(null),
  // Who may order it: a minimum age (1-21) and/or only staying guests; absent = everyone.
  minimumAge: z.number().int().min(1).max(21).nullable().optional(), audience: z.enum(['everyone', 'staying_guests']).optional(),
  // Side dishes served with it, shown under the dish on the site and the table menu.
  accompaniments: z.string().trim().max(300).default(''),
  // Side dishes the dish includes (the customer picks them), and whether this item is a side only sold with such a dish.
  includedSides: z.number().int().min(0).max(20).default(0), isSoldWithDish: z.boolean().default(false),
  // How many people the dish serves, shown on the menu ("Serve 4 pessoas"); 0 = not informed.
  serves: z.number().int().min(0).max(50).default(0),
  // The dish in other languages, and its section's name (the section is the Portuguese `category`; every dish of it may carry the same text, conflicts are refused).
  translations: packTranslationsSchema.optional(), categoryTranslations: packLocaleTextsSchema.optional(),
}));

export const faqFileSchema = z.array(z.object({
  question: z.string().trim().min(1).max(300), answer: z.string().trim().min(1).max(1500), keywords: z.array(z.string()).default([]),
  isActive: z.boolean().default(true), position: z.number().int().min(0).default(0),
  translations: packTranslationsSchema.optional(),
}));

export const NEWS_STATUS = { PUBLISHED: 'published', DRAFT: 'draft' } as const;

export const newsFileSchema = z.array(z.object({
  slug: z.string().max(120).regex(SLUG_PATTERN, 'Use minúsculas, números e hífen'),
  title: z.string().trim().min(1).max(200), excerpt: z.string().trim().min(1).max(500), body: z.string().trim().min(1).max(100_000),
  tags: z.array(z.string().trim().min(1)).max(10).default([]), authorName: z.string().trim().min(1).max(120).optional(),
  coverFile: filePathSchema.optional(), coverAlt: z.string().trim().max(300).optional(),
  publishedAt: z.string().datetime({ offset: true }).optional(),
  status: z.enum([NEWS_STATUS.PUBLISHED, NEWS_STATUS.DRAFT]).default(NEWS_STATUS.DRAFT),
}));

export const botTextsFileSchema = z.partialRecord(z.enum(EDITABLE_BOT_TEXT_KEYS as [string, ...string[]]), z.string().trim().min(1).max(4000));

export type TenantFile = z.output<typeof tenantFileSchema>;
export type PackageFile = z.output<typeof packageFileSchema>;
export type AddonFile = z.output<typeof addonFileSchema>;
export type SuggestionRuleFile = z.output<typeof suggestionRuleFileSchema>;
export type MenuItemFile = z.output<typeof menuItemFileSchema>;
export type FaqFile = z.output<typeof faqFileSchema>;
export type NewsFile = z.output<typeof newsFileSchema>;
export type BotTextsFile = z.output<typeof botTextsFileSchema>;
