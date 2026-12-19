// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { AppEnvironment } from '@/config/environment';
import { PAYMENT_METHOD_KEYS, type AmbientSoundSettings, type SiteSettings } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { buildPublicTheme } from '@/modules/company/companyTheme';
import { buildPublicThemePresets, themePresetsSchema } from '@/modules/company/themePresets';
import { buildAmbientAudioUrl } from '@/modules/media/ambientAudio';
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';
import { buildBrandUrls } from '@/modules/media/brand.service';
import type { SitePhotosService } from '@/modules/media/sitePhotos.service';
import { isPublicTableBookingEnabled } from '@/modules/reservations/tableBookingHours';
import { isOrderPaymentEnabled, isSiteChatEnabled, isUndecidedPackageAllowed, isWelcomeSurpriseEnabled } from './companySwitches';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { DEFAULT_SEASON_NOTICE_DAYS } from '@/shared/booking/seasonHighlights';
import { ValidationError } from '@/shared/errors/AppError';
import { addDaysToIso, isValidIsoDate, readLocalClock } from '@/shared/time/dates';

import { intervalsOfWeekday, isOpenAt, resolveBusinessDay } from './shared/businessSchedule';
import { businessEntriesSchema, businessExceptionsSchema } from './shared/businessSchedule.schema';
import { GOOGLE_ADS_CONVERSION_EVENTS } from './shared/marketingEvents.constant';
import { normalizeSiteLocation } from './shared/siteLocation';
import { reconcileSegmentPackages, siteSegmentsSchema } from './shared/siteSegments';
import { socialLinksSchema } from './shared/socialLinks';
import { activeAnnouncement, type Tenant, type TenantsService } from './tenants.service';
import { lookupForRequest, translateList, type TranslationSource } from '@/modules/translations/publicTranslations';
import { PORTUGUESE_LOOKUP, type TranslationLookup } from '@/modules/translations/translations.service';

const TAG = 'Configurações';
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PUBLIC_SITE_CACHE_SECONDS = 60;

const locationSchema = z.object({
  mapsUrl: z.string().trim().max(500).default(''),
  latitude: z.number().finite().nullable().default(null),
  longitude: z.number().finite().nullable().default(null),
}).transform((value, context) => {
  const result = normalizeSiteLocation(value);
  if (result.isValid) return result.location;
  context.addIssue({ code: 'custom', message: result.message });
  return z.NEVER;
});

const shortTextList = (maximumItems: number, maximumLength: number) => z.array(z.string().trim().min(1).max(maximumLength)).max(maximumItems).default([]);

export const restaurantSchema = z.object({
  title: z.string().trim().max(80).default(''),
  headline: z.string().trim().max(120).default(''),
  summary: z.string().trim().max(400).default(''),
  hours: shortTextList(6, 120),
  highlights: shortTextList(6, 40),
  amenities: shortTextList(8, 80),
  openToVisitors: z.boolean().default(false),
});

export const siteValuesSchema = z.array(z.object({
  icon: z.string().trim().regex(/^[a-z0-9-]{0,30}$/, 'Nome de ícone inválido').transform((value) => value || undefined).optional(),
  title: z.string().trim().min(1).max(60),
  text: z.string().trim().min(1).max(200),
})).max(6).default([]);

export const heroHighlightsSchema = z.array(z.object({
  icon: z.string().trim().regex(/^[a-z0-9-]{0,30}$/, 'Nome de ícone inválido').transform((value) => value || undefined).optional(),
  label: z.string().trim().min(1).max(60),
})).max(6).default([]);

export const staySchema = z.object({
  checkIn: z.string().trim().max(40).default(''),
  checkOut: z.string().trim().max(40).default(''),
  breakfast: z.string().trim().max(120).default(''),
  notice: z.string().trim().max(600).default(''),
  // The season notice shows on the site from this many days before the season starts (and while it runs).
  seasonNoticeDays: z.number().int().min(1).max(365).default(DEFAULT_SEASON_NOTICE_DAYS),
});

export const ambientSoundSchema = z.object({ isEnabled: z.boolean().default(false), isAnimated: z.boolean().optional(), isBirdsEnabled: z.boolean().optional(), startsAutomatically: z.boolean().optional() });

const eventHighlightsSchema = z.array(z.object({
  icon: z.string().trim().regex(/^[a-z0-9-]{0,30}$/, 'Nome de ícone inválido').transform((value) => value || undefined).optional(),
  label: z.string().trim().min(1).max(80),
})).max(8).default([]);

export const eventSpaceSchema = z.object({
  hours: z.string().trim().max(160).default(''),
  eyebrow: z.string().trim().max(60).default(''),
  title: z.string().trim().max(120).default(''),
  subtitle: z.string().trim().max(400).default(''),
  spaces: z.array(z.object({ name: z.string().trim().min(1).max(80), description: z.string().trim().max(400).default('') })).max(4).default([]),
  highlights: eventHighlightsSchema,
  ctaLabel: z.string().trim().max(60).default(''),
  ctaHelp: z.string().trim().max(240).default(''),
  packagesTitle: z.string().trim().max(80).default(''),
  // The "Conheça a disponibilidade" visit form on the events section; on unless the company turns it off.
  isVisitRequestEnabled: z.boolean().default(true),
});

// Settings saved before a field existed lack it; the public payload always carries every field with its default.
function fillDefaults<TSchema extends z.ZodTypeAny>(schema: TSchema, value: unknown): z.output<TSchema> {
  const parsed = schema.safeParse(value ?? {});
  if (parsed.success) return parsed.data;
  const stored: object = typeof value === 'object' && value !== null ? value : {};
  return { ...(schema.parse({}) as object), ...stored } as z.output<TSchema>;
}

export const lodgingPresentationSchema = z.object({ title: z.string().trim().max(80).default('') });
export const newsPresentationSchema = z.object({ title: z.string().trim().max(60).default('') });
export const galleryPresentationSchema = z.object({ title: z.string().trim().max(80).default('') });
export const paymentMethodsSchema = z.array(z.enum(PAYMENT_METHOD_KEYS)).max(PAYMENT_METHOD_KEYS.length).transform((keys) => [...new Set(keys)]);

export const aboutPageSchema = z.object({
  isEnabled: z.boolean().default(false),
  title: z.string().trim().max(120).default(''),
  summary: z.string().trim().max(400).default(''),
  body: z.string().trim().max(40_000).default(''),
}).refine((value) => !value.isEnabled || (value.title.length > 0 && value.body.length > 0), { message: 'Informe o título e o texto da página', path: ['body'] });

export const menuNoticeSchema = z.object({
  isEnabled: z.boolean().default(false),
  title: z.string().trim().max(120).default(''),
  message: z.string().trim().max(800).default(''),
  buttonLabel: z.string().trim().max(40).default(''),
}).refine((value) => !value.isEnabled || (value.title.length > 0 && value.message.length > 0), { message: 'Informe o título e o texto do aviso', path: ['message'] });

const CLOCK_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const tableSlotsSettingsSchema = z.object({
  isPublicEnabled: z.boolean().default(true),
  slots: z.array(z.object({
    label: z.string().trim().min(1, 'Informe o nome do período').max(40),
    times: z.array(z.string().regex(CLOCK_TIME_PATTERN, 'Horário inválido')).min(1, 'Informe ao menos um horário').max(48)
      .transform((times) => [...new Set(times)].sort()),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  })).max(8).default([]),
});

export const assistantSchema = z.object({ name: z.string().trim().max(40).default(''), isFabPeekEnabled: z.boolean().optional() });

const BRAZILIAN_PHONE_DIGITS = /^[1-9]{2}9?\d{8}$/;
export const onCallContactSchema = z.object({
  isEnabled: z.boolean().default(false),
  phone: z.string().trim().transform((value) => value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')).default(''),
  label: z.string().trim().max(60).optional(),
}).refine((value) => !value.isEnabled || BRAZILIAN_PHONE_DIGITS.test(value.phone), { message: 'Informe um telefone brasileiro com DDD', path: ['phone'] })
  .refine((value) => value.phone === '' || BRAZILIAN_PHONE_DIGITS.test(value.phone), { message: 'Informe um telefone brasileiro com DDD', path: ['phone'] });

export const siteSettingsSchema = z.object({
  restaurant: restaurantSchema.optional(),
  values: siteValuesSchema,
  heroHighlights: heroHighlightsSchema,
  stay: staySchema.optional(),
  eventSpace: eventSpaceSchema.optional(),
  segments: siteSegmentsSchema.optional(),
  lodging: lodgingPresentationSchema.optional(),
  news: newsPresentationSchema.optional(),
  gallery: galleryPresentationSchema.optional(),
  paymentMethods: paymentMethodsSchema.optional(),
  about: aboutPageSchema.optional(),
  menuNotice: menuNoticeSchema.optional(),
  tableBooking: tableSlotsSettingsSchema.optional(),
  ambientSound: ambientSoundSchema.optional(),
  assistant: assistantSchema.optional(),
  onCallContact: onCallContactSchema.optional(),
  flowTimeoutMinutes: z.number().int().min(0).max(7 * 24 * 60).optional(),
  flowTimeoutClosingEnabled: z.boolean().optional(),
  themePresets: themePresetsSchema.optional(),
  isThemeTesterEnabled: z.boolean().optional(),
  tagline: z.string().trim().max(160).default(''),
  cityLabel: z.string().trim().max(80).default(''),
  regionLabel: z.string().trim().max(80).default(''),
  socialLinks: socialLinksSchema,
  metaPixelId: z.string().trim().regex(/^\d{0,20}$/, 'O ID do Pixel tem só números').default(''),
  googleTagId: z.string().trim().toUpperCase().regex(/^(|G-[A-Z0-9]{4,20})$/, 'Use o ID de medição do GA4, no formato G-XXXXXXXXXX').default(''),
  googleTagManagerId: z.string().trim().toUpperCase().regex(/^(|GTM-[A-Z0-9]{4,12})$/, 'Use o ID do contêiner, no formato GTM-XXXXXXX').default(''),
  googleAdsId: z.string().trim().toUpperCase().regex(/^(|AW-[0-9]{6,15})$/, 'Use o ID do Google Ads, no formato AW-0000000000').default(''),
  googleAdsConversionLabels: z.partialRecord(z.enum(GOOGLE_ADS_CONVERSION_EVENTS), z.string().trim().regex(/^(|[A-Za-z0-9_-]{6,40})$/, 'Rótulo de conversão inválido')).default({}),
  announcement: z.object({
    isEnabled: z.boolean(),
    title: z.string().trim().max(120),
    message: z.string().trim().max(600),
    discountText: z.string().trim().max(80),
    conditions: z.string().trim().max(800),
    buttonLabel: z.string().trim().max(40),
    buttonUrl: z.string().trim().max(300).refine((value) => value === '' || /^https?:\/\//.test(value), 'Use um link começando com https://'),
    startsOn: z.string().regex(DATE_PATTERN, 'Data inválida').or(z.literal('')),
    endsOn: z.string().regex(DATE_PATTERN, 'Data inválida').or(z.literal('')),
  }).refine((value) => !value.isEnabled || value.title.length > 0, { message: 'Informe o título do aviso', path: ['title'] })
    .refine((value) => !value.startsOn || !value.endsOn || value.startsOn <= value.endsOn, { message: 'O fim precisa ser depois do início', path: ['endsOn'] }),
  location: locationSchema.optional(),
});

// What the Site form sends: a key it omits is not "reset to its default", so the PUT changes only the keys present in the body.
const siteSettingsUpdateSchema = z.object(Object.fromEntries(Object.entries(siteSettingsSchema.shape).map(([key, field]) => [key, field instanceof z.ZodDefault ? field.unwrap().optional() : field]))) as unknown as z.ZodType<Partial<z.output<typeof siteSettingsSchema>>>;

// The stored media id never leaves the API: the site gets the URL of the track (null = play the generated sound).
function buildPublicAmbientSound(params: { readonly settings: AmbientSoundSettings; readonly slug: string }) {
  const { audioId, ...rest } = params.settings;
  return { ...rest, audioUrl: buildAmbientAudioUrl({ slug: params.slug, audioId }) };
}

// Blocks the company did not fill come out empty, so the site can hide them.
function publicPresentation(params: { readonly settings: SiteSettings; readonly slug: string; readonly activePackageIds: ReadonlySet<string>; readonly lookup: TranslationLookup }) {
  const { settings, slug, activePackageIds, lookup } = params;
  return {
    about: settings.about?.isEnabled === true ? settings.about : { isEnabled: false, title: '', summary: '', body: '' },
    restaurant: fillDefaults(restaurantSchema, settings.restaurant),
    values: settings.values ?? [],
    heroHighlights: settings.heroHighlights ?? [],
    stay: fillDefaults(staySchema, settings.stay),
    eventSpace: fillDefaults(eventSpaceSchema, settings.eventSpace),
    // Only what the visitor can open: enabled segments, listing only packages that are active today (never the id of a paused or deleted one).
    segments: translateList({ lookup, entityType: 'segment', items: (settings.segments ?? []).filter((segment) => segment.isEnabled).map(({ isEnabled: _isEnabled, imageId, ...segment }) => ({
      ...segment, packageIds: segment.packageIds.filter((id) => activePackageIds.has(id)), imageUrl: imageId === undefined ? null : buildTenantMediaUrl({ slug, mediaId: imageId }),
    })) }),
    lodging: fillDefaults(lodgingPresentationSchema, settings.lodging),
    news: fillDefaults(newsPresentationSchema, settings.news),
    gallery: fillDefaults(galleryPresentationSchema, settings.gallery),
    paymentMethods: settings.paymentMethods ?? [],
    ambientSound: buildPublicAmbientSound({ settings: settings.ambientSound ?? ambientSoundSchema.parse({}), slug }),
    menuNotice: settings.menuNotice?.isEnabled === true ? settings.menuNotice : menuNoticeSchema.parse({}),
    tableBooking: { slots: settings.tableBooking?.slots ?? [], isPublicEnabled: isPublicTableBookingEnabled(settings) },
    welcomeSurprise: { isEnabled: isWelcomeSurpriseEnabled(settings) },
    packageChoice: { isUndecidedAllowed: isUndecidedPackageAllowed(settings) },
    siteChat: { isEnabled: isSiteChatEnabled(settings) },
    booking: { isPrepaidEnabled: resolveBookingRules(settings.bookingRules).isPrepaidBookingEnabled, isPaymentDetailInSummary: resolveBookingRules(settings.bookingRules).isPaymentDetailInSummary, isOrderPaymentEnabled: isOrderPaymentEnabled(settings) },
    assistant: { name: settings.assistant?.name.trim() ?? '', isFabPeekEnabled: settings.assistant?.isFabPeekEnabled ?? true },
  };
}

const businessHoursSchema = z.object({
  entries: businessEntriesSchema,
  exceptions: businessExceptionsSchema.optional(),
});

const MAXIMUM_PUBLIC_HOURS_DAYS = 62;
const DEFAULT_PUBLIC_HOURS_DAYS = 14;
const publicHoursLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });
const isoDateQuery = z.string().refine(isValidIsoDate, 'Data inválida');
const publicHoursQuerySchema = z.object({ from: isoDateQuery.optional(), to: isoDateQuery.optional() });

export type HasPublishedPosts = (tenantId: string) => Promise<boolean>;

export type TenantsRoutesDependencies = {
  readonly hasPublishedPosts?: HasPublishedPosts | undefined;
  readonly tenantsService: TenantsService;
  readonly packagesService: PackagesService;
  readonly sitePhotosService: SitePhotosService;
  readonly defaultTenantSlug: string;
  readonly appEnvironment: AppEnvironment;
  readonly siteBasePath: string;
  readonly publicBaseUrl: string;
  readonly sentryBrowserDsn?: string | undefined;
  readonly captchaSiteKey?: string | undefined;
  // Origin of the panel (PANEL_ORIGIN): the site lets only it drive the live preview inside its frame.
  readonly panelOrigin?: string | undefined;
  readonly translations?: TranslationSource | undefined;
};

export type PublicEnvironment = 'staging' | 'production' | 'development';

export function toPublicEnvironment(appEnvironment: AppEnvironment): PublicEnvironment {
  return appEnvironment === 'staging' || appEnvironment === 'production' ? appEnvironment : 'development';
}

// Single source of GET /v1/public/site-config; the static handler writes the same object into the site's first byte.
export function buildSiteConfigPayload(params: { readonly defaultTenantSlug: string; readonly appEnvironment: AppEnvironment; readonly siteBasePath: string; readonly publicBaseUrl: string; readonly sentryBrowserDsn?: string | undefined; readonly panelOrigin?: string | undefined; readonly captchaSiteKey?: string | undefined }) {
  return { tenantSlug: params.defaultTenantSlug, environment: toPublicEnvironment(params.appEnvironment), basePath: params.siteBasePath, publicBaseUrl: params.publicBaseUrl.replace(/\/$/, ''), sentryDsn: params.sentryBrowserDsn ?? null, panelOrigin: params.panelOrigin === undefined ? null : new URL(params.panelOrigin).origin, captchaSiteKey: params.captchaSiteKey ?? null };
}

// Single source of GET /v1/public/:slug/site; the static handler writes the same object into the site's first byte.
export async function buildPublicSitePayload(params: { readonly tenant: Tenant; readonly packagesService: PackagesService; readonly sitePhotosService: SitePhotosService; readonly publicEnvironment: PublicEnvironment; readonly lookup?: TranslationLookup; readonly hasPublishedPosts?: HasPublishedPosts }) {
  const { tenant, packagesService, sitePhotosService, publicEnvironment } = params;
  const lookup = params.lookup ?? PORTUGUESE_LOOKUP;
  const active = await packagesService.list({ tenantId: tenant.id, onlyActive: true });
  const toPublic = (category: 'lodging' | 'event') => translateList({ lookup, entityType: 'package', items: active.filter((item) => item.category === category).map((item) => ({
    id: item.id, name: item.name, priceCents: item.priceCents, priceNote: item.priceNote, includes: item.includes, capacity: item.capacity,
  })) });
  const { socialLinks, metaPixelId, googleTagId, googleTagManagerId = '', googleAdsId = '', googleAdsConversionLabels = {}, location, tagline = '', cityLabel = '', regionLabel = '' } = tenant.siteSettings;
  const presentation = publicPresentation({ settings: tenant.siteSettings, slug: tenant.slug, activePackageIds: new Set(active.map((item) => item.id)), lookup });
  // Without a way to count posts the link stays (never hide news by accident).
  const hasPosts = params.hasPublishedPosts === undefined ? true : await params.hasPublishedPosts(tenant.id);
  const sitePhotos = await sitePhotosService.describe({ tenantId: tenant.id, slug: tenant.slug, settings: tenant.siteSettings });
  return lookup.translate({ entityType: 'site', entityKey: 'site', entity: {
    name: tenant.name, timeZone: tenant.timezone, tagline, cityLabel, regionLabel, ...presentation, news: { ...presentation.news, hasPosts }, brand: buildBrandUrls({ slug: tenant.slug, brand: tenant.siteSettings.brand }), theme: buildPublicTheme(tenant.siteSettings.theme), themePresets: buildPublicThemePresets({ presets: tenant.siteSettings.themePresets, isProduction: publicEnvironment === 'production', isEnabled: tenant.siteSettings.isThemeTesterEnabled }), socialLinks, metaPixelId, googleTagId, googleTagManagerId, googleAdsId, googleAdsConversionLabels,
    photos: Object.fromEntries(Object.entries(sitePhotos).map(([kind, photos]) => [kind, photos.map((photo) => photo.url)])),
    photoDetails: Object.fromEntries(Object.entries(sitePhotos).map(([kind, photos]) => [kind, photos.map((photo) => ({ id: photo.id, altText: photo.altText, focalPoint: photo.focalPoint }))])),
    location: location === undefined ? null : { latitude: location.latitude ?? null, longitude: location.longitude ?? null, routeUrl: location.routeUrl },
    announcement: activeAnnouncement({ tenant, now: new Date() }),
    businessHours: tenant.businessHours,
    packages: { lodging: toPublic('lodging'), event: toPublic('event') },
  } });
}

export function buildTenantsRoutes({ hasPublishedPosts, tenantsService, packagesService, sitePhotosService, defaultTenantSlug, appEnvironment, siteBasePath, publicBaseUrl, sentryBrowserDsn, panelOrigin, captchaSiteKey, translations }: TenantsRoutesDependencies): RouteDefinition[] {
  const permission = PERMISSION.SETTINGS_MANAGE;
  const publicEnvironment = toPublicEnvironment(appEnvironment);
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/site-config', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Qual empresa este deploy atende e em que ambiente',
      handler: async () => ({ response: new Response(JSON.stringify({ data: buildSiteConfigPayload({ defaultTenantSlug, appEnvironment, siteBasePath, publicBaseUrl, sentryBrowserDsn, panelOrigin, captchaSiteKey }) }), { headers: {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': '*',
        'cache-control': `public, max-age=${PUBLIC_SITE_CACHE_SECONDS}`,
      } }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/settings/business-hours', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Horário de atendimento (intervalos por dia e exceções por data)',
      handler: async (context) => ({ data: await tenantsService.getBusinessHours(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/settings/business-hours', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar horário de atendimento',
      bodySchema: businessHoursSchema,
      handler: async (context) => ({ data: await tenantsService.updateBusinessHours({ ...actorOf(context), ...context.body }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/business-hours', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Horário de funcionamento resolvido por dia (intervalos e exceções)',
      querySchema: publicHoursQuerySchema,
      handler: async (context) => {
        publicHoursLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const now = new Date();
        const today = readLocalClock({ now, timezone: tenant.timezone }).date;
        const from = context.query.from ?? today;
        const to = context.query.to ?? addDaysToIso({ isoDate: from, days: DEFAULT_PUBLIC_HOURS_DAYS - 1 });
        const span = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
        if (span < 1 || span > MAXIMUM_PUBLIC_HOURS_DAYS) throw new ValidationError(`Informe um período de 1 a ${MAXIMUM_PUBLIC_HOURS_DAYS} dias`);
        const days = Array.from({ length: span }, (_unused, offset) => {
          const day = resolveBusinessDay({ entries: tenant.businessHours, exceptions: tenant.businessExceptions, date: addDaysToIso({ isoDate: from, days: offset }) });
          return { date: day.date, weekday: day.weekday, isClosed: day.isClosed, source: day.source, label: day.label, intervals: day.intervals };
        });
        const weekly = Array.from({ length: 7 }, (_unused, weekday) => ({ weekday, intervals: intervalsOfWeekday({ entries: tenant.businessHours, weekday }) }));
        const body = JSON.stringify({ data: {
          timezone: tenant.timezone, today, openNow: isOpenAt({ entries: tenant.businessHours, exceptions: tenant.businessExceptions, timezone: tenant.timezone, now }), weekly, days,
        } });
        return { response: new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=30' } }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/settings/site', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Redes, Pixel, Google e aviso',
      handler: async (context) => ({ data: await tenantsService.getSiteSettings(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/settings/site', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar redes, Pixel, Google e aviso',
      bodySchema: siteSettingsUpdateSchema,
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        if (context.body.segments) {
          const companyPackageIds = new Set((await packagesService.list({ tenantId })).map((item) => item.id));
          const stored = (await tenantsService.getSiteSettings(tenantId)).segments;
          const segments = reconcileSegmentPackages({ segments: context.body.segments, stored, companyPackageIds });
          return { data: await tenantsService.updateSiteSettings({ ...actorOf(context), settings: { ...context.body, segments } }) };
        }
        return { data: await tenantsService.updateSiteSettings({ ...actorOf(context), settings: context.body }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/settings/about', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar a página "Nossa história"',
      bodySchema: aboutPageSchema,
      handler: async (context) => ({ data: (await tenantsService.updateAboutPage({ ...actorOf(context), about: context.body })).about }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/site', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Configuração pública do site',
      handler: async (context) => {
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const lookup = await lookupForRequest({ translations, tenantId: tenant.id, url: context.url });
        const body = JSON.stringify({ data: await buildPublicSitePayload({ tenant, packagesService, sitePhotosService, publicEnvironment, lookup, ...(hasPublishedPosts ? { hasPublishedPosts } : {}) }) });
        return { response: new Response(body, { headers: {
          'content-type': 'application/json; charset=utf-8',
          'access-control-allow-origin': '*',
          'cache-control': `public, max-age=${PUBLIC_SITE_CACHE_SECONDS}`,
        } }) };
      },
    }),
  ];
}
