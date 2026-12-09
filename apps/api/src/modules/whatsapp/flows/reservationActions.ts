// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowAnswerValidator } from '@adatechnology/meta-whatsapp-module';
import { AddonsService } from '@/modules/catalog/addons.service';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { describeAddonPrice, isAddonApplicable, type AddonView } from '@/shared/booking/addons';
import { guestLimitOfPackage } from '@/modules/catalog/packageCapacity';
import type { PackageCategory, PackageView } from '@/modules/catalog/packages.service';
import { botTextVariable } from '@/modules/notification/templates.constant';
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import { stayTargetOf } from '@/modules/stayRules/stayTarget';
import { canAskAboutPet, hasAutomaticProfiles, isStartAllowed, quoteProfile } from '@/shared/booking/packageBookingRules';
import { isBabyAge } from '@/shared/booking/partyAges';
import { findCalendarOrUndefined } from '@/modules/holidays/holidayCalendar.provider';
import { priceStay, toPriceEstimate } from '@/shared/booking/stayPricing';
import { resolveStayRules } from '@/shared/booking/stayRules';
import { PRICING_MODE } from '@/shared/booking/packageDetails.types';
import { formatMoney } from '@/shared/text/formatters';
import { GuestBookingBlockedError, NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { truncate } from '@/shared/text/normalizeText';
import { daysBetweenIso } from '@/shared/time/holidays';
import { WEEKDAY_NAMES, formatIsoDateBr, weekdayOf } from '@/shared/time/dates';
import { shiftIsoDate } from '@/shared/booking/packageBookingRules';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { hasPersonUsedCoupon } from '@/modules/campaigns/couponPersonUse';
import { reservationRequestInputSchema } from './actionInputs';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, PARTY_CONTEXT } from './botFlows.constant';
import { isOccasionKind, type OccasionKind } from '@/shared/booking/welcome';
import { OCCASION_KINDS_WITHOUT_NOTE } from '@/shared/booking/welcomeOptions';
import { isUndecidedPackageAllowed, isWelcomeSurpriseEnabled } from '@/modules/tenants/companySwitches';
import { botRowLabel } from '@/modules/bot/shared/botLabels.constant';
import { botBookingTranslate } from '@/modules/bot/shared/botSummaryText';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { isReservationOnAccount } from '@/modules/guests/existingGuestAccount';
import { holdPaymentContext } from './holdPaymentContext';
import { PAYMENT_METHOD, type PaymentMethod } from '@/shared/booking/paymentTerms';
import { EMAIL_KEYS_TO_CLEAR, readGuestEmail } from './emailActions';
import { buildHoldTextVariables } from './holdConfirmation';
import { partyOfContext } from './partyActions';
import { QUOTE_COUPON_STATUS, QUOTE_STATUS } from '@/modules/quotes/quote.constant';
import { QUOTE_CHANNEL } from '@/shared/booking/paymentTerms';
import { failedCheck, listRow, pageOf, passedCheck, readNumber, readText } from './flowContext';
import { loadOccasions } from './dateActions';
import { loadTenantPlace } from './locationActions';
import { filterAvailable } from './catalogActions';
import { fitsRequest, isPackageFree, periodOf, startDaysText, stayPeriodOf } from './packageFit';
import { contactPhoneOf } from './contactPhoneActions';
import { buildReservationSummaryText, exceedsPackageWindow, findPackageWindow, type SummaryDiscount } from './summaryBuilders';

const UNKNOWN_PACKAGE_ID = 'none';

const WEEKEND_SEARCH_DAYS = 150;
const WEEKEND_OPTIONS_LIMIT = 6;
export const OTHER_DATE_ID = 'other';

type UpcomingStay = { readonly checkIn: string; readonly checkOut: string | null };

// The next arrivals the chosen package takes (rules, season, free units): for a Friday-to-Sunday package, the next weekends.
async function upcomingStays(params: { readonly services: BotFlowServices; readonly tenantId: string; readonly context: Readonly<Record<string, unknown>> }): Promise<{ readonly stays: readonly UpcomingStay[]; readonly item: PackageView | undefined }> {
  const { services, tenantId, context } = params;
  const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
  const item = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService: services.packagesService, tenantId, packageId }) : undefined;
  if (!item || item.category !== 'lodging') return { stays: [], item };
  const calendar = await loadStayCalendar({ executor: services.database, tenantId });
  const today = new Date().toISOString().slice(0, 10);
  const stays: UpcomingStay[] = [];
  let day = 1;
  while (day <= WEEKEND_SEARCH_DAYS && stays.length < WEEKEND_OPTIONS_LIMIT) {
    const candidate = shiftIsoDate(today, day);
    day += 1;
    if (!fitsRequest({ item, guests: undefined, checkIn: candidate, calendar })) continue;
    const period = periodOf({ item, checkIn: candidate, checkOut: undefined, calendar });
    // eslint-disable-next-line no-await-in-loop -- stops at the limit
    const free = await filterAvailable({ services, tenantId, items: [item], checkIn: candidate, checkOut: period.checkOut ?? undefined, calendar });
    if (free.length === 0) continue;
    stays.push({ checkIn: candidate, checkOut: period.checkOut });
    // Next suggestion starts after this stay, so a package open every day does not list consecutive days.
    day = Math.max(day, daysBetweenIso({ from: today, to: period.checkOut ?? candidate }) + 1);
  }
  return { stays, item };
}

function stayLabel(stay: UpcomingStay): string {
  const weekday = (isoDate: string) => `${WEEKDAY_NAMES[weekdayOf(isoDate)]?.slice(0, 3) ?? ''}`.replace(/^./, (letter) => letter.toUpperCase());
  const short = (isoDate: string) => formatIsoDateBr(isoDate).slice(0, 5);
  const start = `${weekday(stay.checkIn)} ${short(stay.checkIn)}`;
  return stay.checkOut ? `${start} → ${weekday(stay.checkOut)} ${short(stay.checkOut)}` : start;
}

// The optional "celebrating something?" answer; anything but an occasion id is "not informed".
function occasionOfContext(context: Readonly<Record<string, unknown>>): { readonly occasionKind: OccasionKind | null; readonly occasionNote: string | null; readonly addonIds: string[] } {
  const kind = readText(context, CONTEXT_KEY.OCCASION_KIND);
  if (!isOccasionKind(kind)) return { occasionKind: null, occasionNote: null, addonIds: [] };
  const addonId = readText(context, CONTEXT_KEY.ADDON_CHOICE);
  return {
    occasionKind: kind, occasionNote: OCCASION_KINDS_WITHOUT_NOTE.includes(kind) ? null : readText(context, CONTEXT_KEY.OCCASION_NOTE) ?? null,
    addonIds: addonId && addonId !== NO_ADDON_ID ? [addonId] : [],
  };
}

const NO_ADDON_ID = 'none';

// The extras tied to the occasion chosen (those offered whatever the occasion stay on the site and the panel form).
async function offerableAddons(params: { readonly services: Pick<BotFlowServices, 'database'>; readonly tenantId: string; readonly context: Readonly<Record<string, unknown>> }): Promise<AddonView[]> {
  const occasionKind = readText(params.context, CONTEXT_KEY.OCCASION_KIND);
  const packageId = readText(params.context, CONTEXT_KEY.PACKAGE_ID);
  const addons = await new AddonsService(createReservadaCatalogModule(params.services.database)).list({ tenantId: params.tenantId, onlyActive: true });
  const target = { category: kindOf(params.context), packageId: packageId === UNKNOWN_PACKAGE_ID ? null : packageId, occasionKind };
  return addons.filter((addon) => addon.rules.occasionKinds.length > 0 && isAddonApplicable(addon, target));
}
// Adults, children and babies the guest told; the babies come from the ages when they were asked.
function botPartyComposition(context: Readonly<Record<string, unknown>>): { readonly adults: number; readonly children: number; readonly babies: number } {
  const guests = readNumber(context, CONTEXT_KEY.GUESTS) ?? 0;
  const ages = partyOfContext({ context, keys: PARTY_CONTEXT.RESERVATION }).childrenAges;
  return { adults: readNumber(context, CONTEXT_KEY.ADULTS) ?? guests, children: readNumber(context, CONTEXT_KEY.CHILDREN) ?? 0, babies: ages?.filter(isBabyAge).length ?? 0 };
}

// What the booking will get: the quote's automatic offer and validated coupon (the typed one), over the stay's list price.
// A stay the quote refuses has no discount lines; the rules that refuse it were already told to the guest.
async function findDiscount(params: {
  readonly services: Pick<BotFlowServices, 'quotes'>; readonly tenantId: string; readonly context: Readonly<Record<string, unknown>>;
  readonly packageId: string; readonly checkIn: string; readonly checkOut: string | null; readonly phone: string;
}): Promise<SummaryDiscount | undefined> {
  const quotes = params.services.quotes();
  if (!quotes) return undefined;
  const { context } = params;
  const party = partyOfContext({ context, keys: PARTY_CONTEXT.RESERVATION });
  const quote = await quotes.quoteStay({
    tenantId: params.tenantId, packageId: params.packageId, checkIn: params.checkIn, checkOut: params.checkOut, adults: party.adults, childrenAges: party.childrenAges,
    hasPet: readText(context, CONTEXT_KEY.HAS_PET) === 'yes', priceOptionKey: readText(context, CONTEXT_KEY.PRICE_OPTION) ?? null, couponCode: readText(context, CONTEXT_KEY.COUPON_CODE) ?? null,
    channel: QUOTE_CHANNEL.BOT, person: { phone: params.phone, email: undefined, guestAccountId: undefined },
  }).catch((error: unknown) => {
    if (error instanceof ValidationError) return undefined;
    throw error;
  });
  if (quote?.status !== QUOTE_STATUS.PRICED || quote.discountCents <= 0) return undefined;
  const coupon = quote.coupon?.status === QUOTE_COUPON_STATUS.APPLIED && quote.coupon.discountPercent !== null ? { percent: quote.coupon.discountPercent, cents: quote.coupon.discountCents } : undefined;
  return { offer: quote.offer ? { name: quote.offer.name, cents: quote.offer.discountCents } : undefined, coupon, totalCents: quote.totalCents };
}

const BUTTON_TITLE_LIMIT = 20;
const BUTTON_EMOJI_SPACE = 3;
const RESERVATION_KEYS_TO_CLEAR = [
  CONTEXT_KEY.RESERVATION_KIND, CONTEXT_KEY.PACKAGE_ID, CONTEXT_KEY.PACKAGE_NAME, CONTEXT_KEY.CHECK_IN, CONTEXT_KEY.CHECK_OUT,
  CONTEXT_KEY.GUESTS, CONTEXT_KEY.ADULTS, CONTEXT_KEY.CHILDREN, CONTEXT_KEY.CHILDREN_AGES, CONTEXT_KEY.CHILDREN_AGES_TEXT, CONTEXT_KEY.CHILDREN_MONTHS, CONTEXT_KEY.CRIBS_NEEDED, CONTEXT_KEY.CRIB_ANSWER, CONTEXT_KEY.OCCASION_KIND, CONTEXT_KEY.OCCASION_NOTE, CONTEXT_KEY.ADDON_QUESTION, CONTEXT_KEY.ADDON_CHOICE, CONTEXT_KEY.ADDON_IDS, CONTEXT_KEY.ADDON_LABEL, CONTEXT_KEY.PRICE_OPTION, CONTEXT_KEY.PRICE_STEP, CONTEXT_KEY.HAS_PET, CONTEXT_KEY.COUPON_CODE, CONTEXT_KEY.COUPON_ASKED, CONTEXT_KEY.GUEST_NAME, CONTEXT_KEY.NOTES, CONTEXT_KEY.RESERVATION_RECEIPT, CONTEXT_KEY.RESERVATION_CODE,
  ...EMAIL_KEYS_TO_CLEAR,
];

// Only "not found" means the package is gone; any other failure (database, catalog) must surface, not read as "no package".
export async function findPackageOrUndefined(params: {
  readonly packagesService: BotFlowServices['packagesService'];
  readonly tenantId: string;
  readonly packageId: string;
}): Promise<PackageView | undefined> {
  try {
    return await params.packagesService.findById({ tenantId: params.tenantId, packageId: params.packageId });
  } catch (error) {
    if (error instanceof NotFoundError) return undefined;
    throw error;
  }
}

const kindOf = (context: Readonly<Record<string, unknown>>): PackageCategory =>
  (context[CONTEXT_KEY.RESERVATION_KIND] === 'event' ? 'event' : 'lodging');

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// A date refused by the company calendar (season days, day off, blocked date, minimum): the reason, then the season notice.
export async function describeDateRefusal(params: {
  readonly services: Pick<BotFlowServices, 'botTexts' | 'database'> & Partial<Pick<BotFlowServices, 'reservationsService'>>; readonly tenantId: string; readonly item: PackageView; readonly checkIn: string; readonly checkOut: string | undefined;
}): Promise<string | undefined> {
  const { services, tenantId, item, checkIn } = params;
  const calendar = await loadStayCalendar({ executor: services.database, tenantId });
  const resolution = resolveStayRules({ target: stayTargetOf(item), date: checkIn, calendar });
  const period = stayPeriodOf({ item, checkIn, checkOut: params.checkOut, calendar });
  if (period.violation === undefined) {
    // Allowed by the calendar, but the package may already be held on those days.
    if (services.reservationsService === undefined) return undefined;
    const free = await isPackageFree({ reservationsService: services.reservationsService, tenantId, item, checkIn, checkOut: params.checkOut, calendar });
    return free ? undefined : services.botTexts.renderBotText({ tenantId, key: 'stay_date_unavailable', variables: { stayRefusal: 'Essas datas já estão reservadas neste pacote.' } });
  }
  const isPlainStartDay = resolution.season === null && resolution.special === null && !isStartAllowed(resolution.rules, checkIn) && resolution.refusal === period.violation;
  const refusal = isPlainStartDay
    ? await services.botTexts.renderBotText({ tenantId, key: 'package_start_day', variables: { allowedDays: startDaysText({ item, calendar, checkIn }) } })
    : await services.botTexts.renderBotText({ tenantId, key: 'stay_date_unavailable', variables: { stayRefusal: `${period.violation}.` } });
  const notice = resolution.season?.notice
    ? await services.botTexts.renderBotText({ tenantId, key: 'date_season_notice', variables: { seasonName: resolution.season.name, seasonNotice: resolution.season.notice } })
    : undefined;
  return [refusal, notice].filter(Boolean).join('\n\n');
}

// With a package already picked: a start day it does not take (spec 006, or the company calendar), a departure that breaks the
// calendar and a group over what it holds are refused, with the reason or the capacity in the retry text.
export function createGuestLimitValidator(services: Pick<BotFlowServices, 'packagesService' | 'botTexts' | 'database' | 'reservationsService'>): FlowAnswerValidator {
  return async ({ companyId, node, value, context }) => {
    const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
    if (!packageId || packageId === UNKNOWN_PACKAGE_ID) return undefined;
    const isDateAnswer = typeof value === 'string' && ISO_DATE.test(value);
    if (isDateAnswer && (node.contextKey === CONTEXT_KEY.CHECK_IN || node.contextKey === CONTEXT_KEY.CHECK_OUT)) {
      const picked = await findPackageOrUndefined({ packagesService: services.packagesService, tenantId: companyId, packageId });
      const checkIn = node.contextKey === CONTEXT_KEY.CHECK_IN ? value : readText(context, CONTEXT_KEY.CHECK_IN);
      if (!picked || !checkIn) return undefined;
      // The check-in alone is judged on the arrival; the departure question then checks the whole stay.
      const checkOut = node.contextKey === CONTEXT_KEY.CHECK_OUT ? value : undefined;
      const message = await describeDateRefusal({ services, tenantId: companyId, item: picked, checkIn, checkOut });
      return message === undefined ? undefined : { isValid: false, message };
    }
    if ((node.contextKey !== CONTEXT_KEY.GUESTS && node.contextKey !== CONTEXT_KEY.ADULTS) || typeof value !== 'number') return undefined;
    const chosen = await findPackageOrUndefined({ packagesService: services.packagesService, tenantId: companyId, packageId });
    const limit = chosen ? guestLimitOfPackage(chosen) : undefined;
    if (limit === undefined || value <= limit) return undefined;
    const message = await services.botTexts.renderBotText({ tenantId: companyId, key: 'over_capacity', variables: { capacity: String(limit) } });
    return { isValid: false, message };
  };
}

export function createReservationProviders(services: BotFlowServices): ChoiceProviders {
  return {
    [CHOICE_PROVIDER.RESERVATION_PACKAGES]: async ({ session, context, page, pageSize }) => {
      const [items, calendar, settings] = await Promise.all([
        services.packagesService.list({ tenantId: session.companyId, onlyActive: true, category: kindOf(context) }),
        loadStayCalendar({ executor: services.database, tenantId: session.companyId }),
        services.tenantsService.getSiteSettings(session.companyId),
      ]);
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const checkOut = readText(context, CONTEXT_KEY.CHECK_OUT);
      const fitting = items.filter((item) => fitsRequest({ item, guests: readNumber(context, CONTEXT_KEY.GUESTS), checkIn, checkOut, calendar }));
      const available = await filterAvailable({ services, tenantId: session.companyId, items: fitting, checkIn, checkOut, calendar });
      const packageRows = available.map((item) => listRow({ id: item.id, title: `📦 ${item.name}` }));
      // An empty list cannot be sent, so with nothing to pick the way out stays even when the company turned it off.
      const isUndecidedOffered = isUndecidedPackageAllowed(settings) || packageRows.length === 0;
      const options = isUndecidedOffered ? [...packageRows, listRow({ id: UNKNOWN_PACKAGE_ID, title: botRowLabel('dontKnowYet') })] : packageRows;
      return pageOf({ options, page, pageSize });
    },
    [CHOICE_PROVIDER.RESERVATION_WEEKENDS]: async ({ session, context, page, pageSize }) => {
      const { stays } = await upcomingStays({ services, tenantId: session.companyId, context });
      const occasions = await loadOccasions({ services, tenantId: session.companyId, isoDates: stays.flatMap((stay) => [stay.checkIn, ...(stay.checkOut ? [stay.checkOut] : [])]) });
      const rows = stays.map((stay) => {
        const holiday = [stay.checkIn, stay.checkOut].map((date) => (date ? occasions[date] : undefined)).find((occasion) => occasion?.holiday ?? occasion?.commemorative);
        const note = holiday?.holiday ?? holiday?.commemorative;
        return listRow({ id: stay.checkIn, title: stayLabel(stay), ...(note ? { description: note } : {}) });
      });
      return pageOf({ options: [...rows, listRow({ id: OTHER_DATE_ID, title: '🗓️ Outra data' })], page, pageSize });
    },
    [CHOICE_PROVIDER.ADDON_OFFERS]: async ({ session, context, page, pageSize }) => {
      const addons = await offerableAddons({ services, tenantId: session.companyId, context });
      const options = [
        listRow({ id: NO_ADDON_ID, title: botRowLabel('noAddon') }),
        ...addons.map((addon) => listRow({ id: addon.id, title: addon.name, description: `${addon.groupName} · ${describeAddonPrice(addon)}` })),
      ];
      return pageOf({ options, page, pageSize });
    },
    [CHOICE_PROVIDER.PRICE_OPTIONS]: async ({ session, context, page, pageSize }) => {
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const chosen = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService: services.packagesService, tenantId: session.companyId, packageId }) : undefined;
      const profiles = chosen?.details.pricing.mode === PRICING_MODE.PROFILE ? chosen.details.pricing.profiles : [];
      return pageOf({ options: profiles.map((profile) => listRow({ id: profile.key, title: profile.label, description: formatMoney(profile.priceCents) })), page, pageSize });
    },
  };
}

export function createReservationActions(services: BotFlowServices): FlowActions {
  const { packagesService, contactsRepository, reservationsService, reservationClaimsService, database, botTexts, tenantsService } = services;
  const contactName = (params: { readonly tenantId: string; readonly phone: string }) =>
    contactsRepository.findName({ executor: database, ...params });
  return {
    // The package list asks dates and people first, over a clean slate.
    [FLOW_ACTION.START_PACKAGE_SEARCH]: async ({ node }) => ({ context: {
      ...Object.fromEntries(RESERVATION_KEYS_TO_CLEAR.map((key) => [key, null])),
      [CONTEXT_KEY.RESERVATION_KIND]: node.actionParams?.['category'] ?? null,
      [CONTEXT_KEY.RESERVATION_PRESET]: false, [CONTEXT_KEY.PRESET_APPLIED]: false, [CONTEXT_KEY.DATES_KNOWN]: false, [CONTEXT_KEY.INVALID_COUNT]: 0,
    } }),
    // Coming from "Quero reservar" keeps the package and the dates and people already answered; otherwise starts clean.
    [FLOW_ACTION.START_RESERVATION]: async ({ context }) => {
      const isPreset = context[CONTEXT_KEY.RESERVATION_PRESET] === true && Boolean(readText(context, CONTEXT_KEY.PACKAGE_ID));
      const hasStayDates = kindOf(context) === 'event' || Boolean(readText(context, CONTEXT_KEY.CHECK_OUT));
      const isDatesKnown = isPreset && Boolean(readText(context, CONTEXT_KEY.CHECK_IN)) && Boolean(readNumber(context, CONTEXT_KEY.GUESTS)) && hasStayDates;
      const kept: readonly string[] = [
        ...(isPreset ? [CONTEXT_KEY.RESERVATION_KIND, CONTEXT_KEY.PACKAGE_ID, CONTEXT_KEY.PACKAGE_NAME] : []),
        ...(isDatesKnown ? [CONTEXT_KEY.CHECK_IN, CONTEXT_KEY.CHECK_OUT, CONTEXT_KEY.GUESTS, CONTEXT_KEY.ADULTS, CONTEXT_KEY.CHILDREN, CONTEXT_KEY.CHILDREN_AGES, CONTEXT_KEY.CHILDREN_MONTHS, CONTEXT_KEY.CRIBS_NEEDED, CONTEXT_KEY.CRIB_ANSWER] : []),
      ];
      const cleared = RESERVATION_KEYS_TO_CLEAR.filter((key) => !kept.includes(key));
      return { context: {
        ...Object.fromEntries(cleared.map((key) => [key, null])),
        [CONTEXT_KEY.RESERVATION_PRESET]: false, [CONTEXT_KEY.PRESET_APPLIED]: isPreset, [CONTEXT_KEY.DATES_KNOWN]: isDatesKnown,
        [CONTEXT_KEY.INVALID_COUNT]: 0,
      } };
    },
    [FLOW_ACTION.ROUTE_RESERVATION_KIND]: async ({ session, context }) => {
      const items = await packagesService.list({ tenantId: session.companyId, onlyActive: true, category: kindOf(context) });
      return { context: { [CONTEXT_KEY.PACKAGE_ID]: null, [CONTEXT_KEY.PACKAGE_NAME]: null, [CONTEXT_KEY.CHECK_PASSED]: items.length > 0 } };
    },
    [FLOW_ACTION.SET_RESERVATION_PACKAGE]: async ({ session, context }) => {
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const items = await packagesService.list({ tenantId: session.companyId, onlyActive: true, category: kindOf(context) });
      const item = items.find((candidate) => candidate.id === packageId);
      return { context: { [CONTEXT_KEY.PACKAGE_ID]: item?.id ?? null, [CONTEXT_KEY.PACKAGE_NAME]: item?.name ?? null } };
    },
    // A package of fixed length (Friday → Sunday) needs no departure question: it is set here and the question is skipped.
    // Only worth asking "which weekend?" when the package is known and has dates to offer; otherwise the plain date question follows.
    [FLOW_ACTION.CHECK_WEEKEND_OPTIONS]: async ({ session, context }) => {
      const { stays } = await upcomingStays({ services, tenantId: session.companyId, context });
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: stays.length > 0 } };
    },
    [FLOW_ACTION.APPLY_FIXED_LENGTH]: async ({ session, context }) => {
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const chosen = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService, tenantId: session.companyId, packageId }) : undefined;
      if (!chosen || !checkIn || chosen.category !== 'lodging') return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      // A season can fix the length too (arrive Wednesday, always leave on Sunday).
      const calendar = await loadStayCalendar({ executor: database, tenantId: session.companyId });
      if (resolveStayRules({ target: stayTargetOf(chosen), date: checkIn, calendar }).rules.nights === null) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      return { context: passedCheck({ [CONTEXT_KEY.CHECK_OUT]: periodOf({ item: chosen, checkIn, checkOut: undefined, calendar }).checkOut }) };
    },
    // manual profile → "Qual opção?"; profiles with match rules → the profile comes from the party (a pet question only when it matters).
    [FLOW_ACTION.CHECK_PRICE_OPTIONS]: async ({ session, context }) => {
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const chosen = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService, tenantId: session.companyId, packageId }) : undefined;
      const pricing = chosen?.details.pricing;
      // The texts of this step name the package; the context may have lost the name (preset, "não sei ainda"), so it is refreshed here.
      const packageName = chosen ? { [CONTEXT_KEY.PACKAGE_NAME]: chosen.name } : {};
      if (!pricing || (!pricing.composition && (pricing.mode !== PRICING_MODE.PROFILE || pricing.profiles.length === 0))) return { context: { ...packageName, [CONTEXT_KEY.PRICE_STEP]: 'none', [CONTEXT_KEY.PRICE_OPTION]: null } };
      if (!hasAutomaticProfiles(pricing)) return { context: { ...packageName, [CONTEXT_KEY.PRICE_STEP]: 'manual' } };
      const party = botPartyComposition(context);
      const petAnswer = readText(context, CONTEXT_KEY.HAS_PET);
      if (petAnswer === undefined && canAskAboutPet({ pricing, party })) return { context: { ...packageName, [CONTEXT_KEY.PRICE_STEP]: 'pet' } };
      const quote = quoteProfile({ pricing, party: { ...party, hasPet: petAnswer === 'yes' } });
      // The text names the package, so it is filled here from the package itself (the flow texts are filled before the conversation context exists).
      const noMatchText = quote ? {} : { [botTextVariable('price_no_match')]: await botTexts.renderBotText({ tenantId: session.companyId, key: 'price_no_match', variables: { packageName: chosen?.name ?? '' } }) };
      return { context: { ...packageName, ...noMatchText, [CONTEXT_KEY.PRICE_STEP]: quote ? 'none' : 'no_match', [CONTEXT_KEY.PRICE_OPTION]: pricing.composition ? null : quote?.profile.key ?? null } };
    },
    // Before the summary: an automatic campaign needs no question; an open campaign that asks for a coupon makes the robot ask once.
    [FLOW_ACTION.CHECK_COUPON_OFFER]: async ({ session, context }) => {
      const campaigns = services.campaigns();
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      if (!campaigns || context[CONTEXT_KEY.COUPON_ASKED] === true || !packageId || packageId === UNKNOWN_PACKAGE_ID) return { context: { [CONTEXT_KEY.CHECK_PASSED]: true } };
      if (await campaigns.findAutomatic({ tenantId: session.companyId })) return { context: { [CONTEXT_KEY.CHECK_PASSED]: true } };
      const { timezone } = await services.tenantsService.findById(session.companyId);
      const isOffered = (await campaigns.findPublic({ tenantId: session.companyId, timezone })) !== undefined;
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: !isOffered } };
    },
    [FLOW_ACTION.APPLY_COUPON]: async ({ session, context }) => {
      const campaigns = services.campaigns();
      const code = readText(context, CONTEXT_KEY.COUPON_CODE);
      const coupon = campaigns && code ? await campaigns.resolveCoupon({ tenantId: session.companyId, code }).catch((error: unknown) => {
        if (error instanceof ValidationError) return undefined;
        throw error;
      }) : undefined;
      if (!coupon) return { context: { ...failedCheck(context), [CONTEXT_KEY.COUPON_CODE]: null } };
      const isUsed = await hasPersonUsedCoupon({ executor: services.database, tenantId: session.companyId, person: { phone: session.whatsappNumber, email: undefined, guestAccountId: undefined } });
      if (isUsed) {
        const notice = await botTexts.renderBotText({ tenantId: session.companyId, key: 'coupon_already_used', variables: {} });
        return { context: passedCheck({ [CONTEXT_KEY.COUPON_CODE]: null, [CONTEXT_KEY.COUPON_ASKED]: true, [CONTEXT_KEY.COUPON_USED]: true, [botTextVariable('coupon_already_used')]: notice }) };
      }
      return { context: passedCheck({ [CONTEXT_KEY.COUPON_CODE]: coupon.couponCode ?? code, [CONTEXT_KEY.COUPON_ASKED]: true }) };
    },
    // The robot says the discount was already used (the booking is not refused: it goes on without the coupon).
    [FLOW_ACTION.CHECK_COUPON_USED]: async ({ context }) => ({ context: { [CONTEXT_KEY.CHECK_PASSED]: context[CONTEXT_KEY.COUPON_USED] !== true, [CONTEXT_KEY.COUPON_USED]: false } }),
    [FLOW_ACTION.PREPARE_GUEST_NAME]: async ({ session }) => {
      const name = await contactName({ tenantId: session.companyId, phone: session.whatsappNumber });
      const firstName = name?.trim().split(/\s+/)[0];
      if (!firstName) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      return { context: passedCheck({ [CONTEXT_KEY.NAME_BUTTON_TITLE]: truncate(firstName, BUTTON_TITLE_LIMIT - BUTTON_EMOJI_SPACE) }) };
    },
    [FLOW_ACTION.USE_PROFILE_NAME]: async ({ session }) => {
      const name = await contactName({ tenantId: session.companyId, phone: session.whatsappNumber });
      return { context: name ? passedCheck({ [CONTEXT_KEY.GUEST_NAME]: name }) : { [CONTEXT_KEY.CHECK_PASSED]: false } };
    },
    [FLOW_ACTION.CHECK_WELCOME_SURPRISE]: async ({ session }) => {
      const settings = await tenantsService.getSiteSettings(session.companyId);
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: isWelcomeSurpriseEnabled(settings) } };
    },
    [FLOW_ACTION.CHECK_ADDONS]: async ({ session, context }) => {
      const addons = await offerableAddons({ services, tenantId: session.companyId, context });
      return { context: addons.length > 0 ? passedCheck() : { [CONTEXT_KEY.CHECK_PASSED]: false, [CONTEXT_KEY.ADDON_IDS]: [], [CONTEXT_KEY.ADDON_LABEL]: null } };
    },
    [FLOW_ACTION.SET_ADDON]: async ({ session, context }) => {
      const addonId = readText(context, CONTEXT_KEY.ADDON_CHOICE);
      const chosen = addonId && addonId !== NO_ADDON_ID ? (await offerableAddons({ services, tenantId: session.companyId, context })).find((addon) => addon.id === addonId) : undefined;
      return { context: { [CONTEXT_KEY.ADDON_IDS]: chosen ? [chosen.id] : [], [CONTEXT_KEY.ADDON_LABEL]: chosen?.name ?? null } };
    },
    [FLOW_ACTION.BUILD_RESERVATION_SUMMARY]: async ({ session, context }) => {
      const tenantId = session.companyId;
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const chosen = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService, tenantId, packageId }) : undefined;
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const calendar = await loadStayCalendar({ executor: database, tenantId });
      const period = chosen && checkIn ? periodOf({ item: chosen, checkIn, checkOut: readText(context, CONTEXT_KEY.CHECK_OUT), calendar }) : undefined;
      const checkOut = kindOf(context) === 'lodging' ? readText(context, CONTEXT_KEY.CHECK_OUT) : period?.checkOut ?? undefined;
      const pricing = chosen && checkIn ? resolveStayRules({ target: stayTargetOf(chosen), date: checkIn, calendar }).pricing : undefined;
      const stayPricing = chosen && checkIn && pricing ? priceStay({
        pricing, isSeasonal: pricing !== chosen.details.pricing, holidayRule: pricing.holiday ?? chosen.details.pricing.holiday, kind: chosen.category, checkIn, checkOut: period?.checkOut ?? null,
        optionKey: readText(context, CONTEXT_KEY.PRICE_OPTION) ?? null, party: { ...botPartyComposition(context), hasPet: readText(context, CONTEXT_KEY.HAS_PET) === 'yes' }, baseNights: chosen.details.booking.nights, basePriceCents: chosen.priceCents, translate: botBookingTranslate(),
        calendar: await findCalendarOrUndefined({ provider: services.holidayCalendars, tenantId, from: checkIn, to: period?.checkOut ?? checkIn }),
      }) : undefined;
      const estimate = stayPricing ? toPriceEstimate(stayPricing, botBookingTranslate()) : undefined;
      const isoDates = [checkIn, checkOut].filter((date): date is string => Boolean(date));
      const [occasions, place] = await Promise.all([loadOccasions({ services, tenantId, isoDates }), loadTenantPlace({ services, tenantId })]);
      const nights = checkIn && checkOut ? daysBetweenIso({ from: checkIn, to: checkOut }) : 0;
      const window = findPackageWindow(chosen);
      const windowNote = exceedsPackageWindow({ window, nights }) && window
        ? await botTexts.renderBotText({ tenantId, key: 'summary_window_note', variables: { windowFrom: window.fromName, windowTo: window.toName } })
        : undefined;
      const discount = estimate && chosen && checkIn ? await findDiscount({ services, tenantId, context, packageId: chosen.id, checkIn, checkOut: checkOut ?? null, phone: `+${session.whatsappNumber}` }) : undefined;
      const receipt = buildReservationSummaryText({
        context, item: chosen, kind: kindOf(context), occasions, address: place.address, ...(windowNote ? { windowNote } : {}),
        ...(estimate ? { estimate } : {}), ...(discount ? { discount } : {}), ...(checkOut && kindOf(context) === 'event' ? { eventEnd: checkOut } : {}),
      });
      return { context: { [CONTEXT_KEY.RESERVATION_RECEIPT]: receipt } };
    },
    // Before the hold: when the stay becomes a paid pre-reservation that the company charges and more than one way to pay fits it, the guest picks (Pix, card, boleto).
    [FLOW_ACTION.CHECK_PAYMENT_METHODS]: async ({ session, context }) => {
      const reservationParams = reservationParamsOf({ session, context });
      const methods = reservationParams ? await services.placeHold()?.paymentMethodsFor(reservationParams) : undefined;
      const isChoice = methods !== undefined && methods.length > 1;
      return { context: {
        [CONTEXT_KEY.CHECK_PASSED]: isChoice, [CONTEXT_KEY.PAYMENT_METHOD_CHOICE]: isChoice ? null : methods?.[0] ?? null,
        [CONTEXT_KEY.HAS_BOLETO_OPTION]: methods?.includes(PAYMENT_METHOD.BOLETO) ?? false,
        [CONTEXT_KEY.HAS_CARD_OPTION]: methods?.includes(PAYMENT_METHOD.CARD) ?? false,
      } };
    },
    [FLOW_ACTION.CREATE_RESERVATION_REQUEST]: async ({ node, session, context }) => {
      const reservationParams = reservationParamsOf({ session, context });
      if (!reservationParams) return { next: String(node.actionParams?.['whenIncomplete'] ?? '') };
      const placeHold = services.placeHold();
      // A company that takes paid pre-reservations holds the dates for a priced stay; everything else stays the usual request.
      const created = await (placeHold ? placeHold.holdOrRequest(reservationParams) : reservationsService.create(reservationParams).then((reservation) => ({ reservation, isHold: false, payment: undefined }))).catch((error: unknown) => {
        if (error instanceof GuestBookingBlockedError) return undefined;
        throw error;
      });
      if (!created) {
        const notice = await botTexts.renderBotText({ tenantId: session.companyId, key: 'reservation_cancel_blocked', variables: {} });
        return { context: { [botTextVariable('reservation_cancel_blocked')]: notice }, next: String(node.actionParams?.['whenBlocked'] ?? '') };
      }
      const { reservation, isHold, payment } = created;
      // Someone who already has an account got the reservation on it when it was created: no sign-up link then, only the way into the guest area.
      const isLinked = await isReservationOnAccount({ executor: database, reservationId: reservation.id });
      const claimUrl = isLinked ? reservationClaimsService.buildAccountPageLink() : reservationClaimsService.buildLink(await reservationClaimsService.issue({ tenantId: session.companyId, reservationId: reservation.id }));
      const { hold } = reservation;
      const confirmation = await botTexts.renderBotText({
        tenantId: session.companyId, key: isHold && hold?.expiresAt ? (hold.balanceCents <= 0 ? 'reservation_hold_confirmed_full' : 'reservation_hold_confirmed') : 'reservation_confirmed',
        variables: { reservationCode: reservation.code, reservationClaimUrl: claimUrl, ...(isHold && hold?.expiresAt ? buildHoldTextVariables({ expiresAt: hold.expiresAt, depositCents: hold.depositCents, totalCents: hold.totalCents }) : {}) },
      });
      // The payment link opens the payment page of this very reservation with no sign-in (signed token); without a deadline it falls back to "Minha conta" (`?reserva=`),
      // where the guest signs in as the owner (a stranger finds nothing, the code is not a credential); the one-time claim token, when there is one, links the reservation on the way.
      // With a deadline to pay the link is the signed, no-login payment page (valid until that deadline, only for this reservation); otherwise the guest area as before.
      const payUrl = reservationClaimsService.buildPaymentLink({ reservationId: reservation.id, code: reservation.code, holdExpiresAt: hold?.expiresAt ? new Date(hold.expiresAt) : undefined, now: services.now() })
        ?? withReservationFocus({ url: claimUrl, code: reservation.code });
      const paymentContext = await holdPaymentContext({ database, tenantId: session.companyId, reservationId: reservation.id, payment, cardPageUrl: payUrl,
        awaitsPayment: isHold && hold?.expiresAt !== undefined && hold.expiresAt !== null && reservationParams.paymentMethod !== PAYMENT_METHOD.BOLETO });
      return { context: {
        [CONTEXT_KEY.RESERVATION_CODE]: reservation.code, [CONTEXT_KEY.RESERVATION_CLAIM_URL]: claimUrl, [CONTEXT_KEY.ACCOUNT_LINKED]: isLinked,
        [botTextVariable('reservation_confirmed')]: confirmation,
        ...paymentContext, [CONTEXT_KEY.PAYMENT_PAGE_URL]: payUrl,
        // The boleto is issued in the guest area (CPF and address are asked there): the button there replaces the Pix code and the card link.
        [CONTEXT_KEY.HAS_PAYMENT_BOLETO]: isHold && reservationParams.paymentMethod === PAYMENT_METHOD.BOLETO && !paymentContext[CONTEXT_KEY.HAS_PAYMENT_PIX] && !paymentContext[CONTEXT_KEY.HAS_PAYMENT_CARD],
        // Rendered here with its amount: a flow text is filled with the company variables only, never with this turn's.
        ...(paymentContext.securityDepositAmount ? { [CONTEXT_KEY.SECURITY_DEPOSIT_TEXT]: await botTexts.renderBotText({
          tenantId: session.companyId, key: 'reservation_security_deposit', variables: { securityDepositAmount: String(paymentContext.securityDepositAmount) },
        }) } : {}),
      } };
    },
  };
}

const PAYMENT_METHOD_VALUES: ReadonlySet<string> = new Set(Object.values(PAYMENT_METHOD));

// What the robot collected, as the hold (or the request) takes it; undefined when something required is missing. The chosen way to pay rides along when there is one.
function reservationParamsOf(params: { readonly session: { readonly companyId: string; readonly whatsappNumber: string }; readonly context: Record<string, unknown> }) {
  const { session, context } = params;
  const kind = kindOf(context);
  const parsed = reservationRequestInputSchema.safeParse({
    checkIn: readText(context, CONTEXT_KEY.CHECK_IN), checkOut: kind === 'lodging' ? readText(context, CONTEXT_KEY.CHECK_OUT) ?? null : null,
    guests: readNumber(context, CONTEXT_KEY.GUESTS), guestName: readText(context, CONTEXT_KEY.GUEST_NAME), notes: readText(context, CONTEXT_KEY.NOTES) ?? '',
  });
  if (!parsed.success) return undefined;
  const { checkIn, checkOut, guests, guestName, notes } = parsed.data;
  const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID) ?? null;
  const priceOptionKey = readText(context, CONTEXT_KEY.PRICE_OPTION) ?? null;
  const chosenMethod = readText(context, CONTEXT_KEY.PAYMENT_METHOD_CHOICE);
  return {
    tenantId: session.companyId, channel: 'whatsapp' as const, locale: currentBotLocale(),
    ...(chosenMethod && PAYMENT_METHOD_VALUES.has(chosenMethod) ? { paymentMethod: chosenMethod as PaymentMethod } : {}),
    input: {
      kind, packageId: packageId === UNKNOWN_PACKAGE_ID ? null : packageId, guestName, priceOptionKey, hasPet: readText(context, CONTEXT_KEY.HAS_PET) === 'yes',
      // "+" keeps the number as WhatsApp sent it (simulator numbers start with 0).
      guestPhone: `+${contactPhoneOf({ whatsappNumber: session.whatsappNumber, context })}`, couponCode: readText(context, CONTEXT_KEY.COUPON_CODE) ?? null, guestEmail: readGuestEmail(context), checkIn, checkOut, guests, notes, ...partyOfContext({ context, keys: PARTY_CONTEXT.RESERVATION }),
      ...occasionOfContext(context),
    },
  };
}

// "?reserva=<code>" is what the site's "Minha conta" scrolls to; appended to the claim link (which may already carry its token).
export function withReservationFocus(params: { readonly url: string; readonly code: string }): string {
  const link = new URL(params.url);
  link.searchParams.set('reserva', params.code);
  return link.toString();
}
