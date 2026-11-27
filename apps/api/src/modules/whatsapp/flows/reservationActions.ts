// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowAnswerValidator } from '@adatechnology/meta-whatsapp-module';
import { AddonsService } from '@/modules/catalog/addons.service';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { describeAddonPrice, isAddonApplicable, type AddonView } from '@/shared/booking/addons';
import { guestLimitOfPackage } from '@/modules/catalog/packageCapacity';
import type { PackageCategory, PackageView } from '@/modules/catalog/packages.service';
import { botTextVariable } from '@/modules/notification/templates.constant';
import { canAskAboutPet, estimatePrice, hasAutomaticProfiles, isStartAllowed, matchProfile } from '@/shared/booking/packageBookingRules';
import { PRICING_MODE } from '@/shared/booking/packageDetails.types';
import { formatMoney } from '@/shared/text/formatters';
import { NotFoundError } from '@/shared/errors/AppError';
import { truncate } from '@/shared/text/normalizeText';
import { daysBetweenIso } from '@/shared/time/holidays';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { reservationRequestInputSchema } from './actionInputs';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, PARTY_CONTEXT } from './botFlows.constant';
import { isOccasionKind, type OccasionKind } from '@/shared/booking/welcome';
import { OCCASION_KINDS_WITHOUT_NOTE } from '@/shared/booking/welcomeOptions';
import { partyOfContext } from './partyActions';
import { listRow, pageOf, passedCheck, readNumber, readText } from './flowContext';
import { loadOccasions } from './dateActions';
import { loadTenantPlace } from './locationActions';
import { filterAvailable } from './catalogActions';
import { fitsRequest, periodOf, startDaysText } from './packageFit';
import { buildReservationSummaryText, exceedsPackageWindow, findPackageWindow } from './summaryBuilders';

const UNKNOWN_PACKAGE_ID = 'none';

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
const BUTTON_TITLE_LIMIT = 20;
const BUTTON_EMOJI_SPACE = 3;
const RESERVATION_KEYS_TO_CLEAR = [
  CONTEXT_KEY.RESERVATION_KIND, CONTEXT_KEY.PACKAGE_ID, CONTEXT_KEY.PACKAGE_NAME, CONTEXT_KEY.CHECK_IN, CONTEXT_KEY.CHECK_OUT,
  CONTEXT_KEY.GUESTS, CONTEXT_KEY.ADULTS, CONTEXT_KEY.CHILDREN, CONTEXT_KEY.CHILDREN_AGES, CONTEXT_KEY.CHILDREN_AGES_TEXT, CONTEXT_KEY.CHILDREN_MONTHS, CONTEXT_KEY.CRIBS_NEEDED, CONTEXT_KEY.CRIB_ANSWER, CONTEXT_KEY.OCCASION_KIND, CONTEXT_KEY.OCCASION_NOTE, CONTEXT_KEY.ADDON_QUESTION, CONTEXT_KEY.ADDON_CHOICE, CONTEXT_KEY.ADDON_IDS, CONTEXT_KEY.ADDON_LABEL, CONTEXT_KEY.PRICE_OPTION, CONTEXT_KEY.PRICE_STEP, CONTEXT_KEY.HAS_PET, CONTEXT_KEY.GUEST_NAME, CONTEXT_KEY.NOTES, CONTEXT_KEY.RESERVATION_RECEIPT, CONTEXT_KEY.RESERVATION_CODE,
];

// Only "not found" means the package is gone; any other failure (database, catalog) must surface, not read as "no package".
async function findPackageOrUndefined(params: {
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

// With a package already picked: a start day it does not take (spec 006) and a group over what it holds are refused,
// with the allowed days or the capacity in the retry text.
export function createGuestLimitValidator(services: Pick<BotFlowServices, 'packagesService' | 'botTexts'>): FlowAnswerValidator {
  return async ({ companyId, node, value, context }) => {
    const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
    if (!packageId || packageId === UNKNOWN_PACKAGE_ID) return undefined;
    if (node.contextKey === CONTEXT_KEY.CHECK_IN && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const picked = await findPackageOrUndefined({ packagesService: services.packagesService, tenantId: companyId, packageId });
      if (!picked || isStartAllowed(picked.details.booking, value)) return undefined;
      return { isValid: false, message: await services.botTexts.renderBotText({ tenantId: companyId, key: 'package_start_day', variables: { allowedDays: startDaysText(picked) } }) };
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
      const items = await services.packagesService.list({ tenantId: session.companyId, onlyActive: true, category: kindOf(context) });
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const fitting = items.filter((item) => fitsRequest({ item, guests: readNumber(context, CONTEXT_KEY.GUESTS), checkIn }));
      const available = await filterAvailable({ services, tenantId: session.companyId, items: fitting, checkIn, checkOut: readText(context, CONTEXT_KEY.CHECK_OUT) });
      const options = [
        ...available.map((item) => listRow({ id: item.id, title: `📦 ${item.name}` })),
        listRow({ id: UNKNOWN_PACKAGE_ID, title: '🤷 Ainda não sei' }),
      ];
      return pageOf({ options, page, pageSize });
    },
    [CHOICE_PROVIDER.ADDON_OFFERS]: async ({ session, context, page, pageSize }) => {
      const addons = await offerableAddons({ services, tenantId: session.companyId, context });
      const options = [
        listRow({ id: NO_ADDON_ID, title: '🚫 Não, obrigado' }),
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
  const { packagesService, contactsRepository, reservationsService, reservationClaimsService, database, botTexts } = services;
  const contactName = (params: { readonly tenantId: string; readonly phone: string }) =>
    contactsRepository.findName({ executor: database, ...params });
  return {
    // The package list asks dates and people first, over a clean slate.
    [FLOW_ACTION.START_PACKAGE_SEARCH]: async () => ({ context: {
      ...Object.fromEntries(RESERVATION_KEYS_TO_CLEAR.map((key) => [key, null])),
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
    [FLOW_ACTION.APPLY_FIXED_LENGTH]: async ({ session, context }) => {
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const chosen = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService, tenantId: session.companyId, packageId }) : undefined;
      if (!chosen || !checkIn || chosen.category !== 'lodging' || chosen.details.booking.nights === null) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      return { context: passedCheck({ [CONTEXT_KEY.CHECK_OUT]: periodOf({ item: chosen, checkIn, checkOut: undefined }).checkOut }) };
    },
    // manual profile → "Qual opção?"; profiles with match rules → the profile comes from the party (a pet question only when it matters).
    [FLOW_ACTION.CHECK_PRICE_OPTIONS]: async ({ session, context }) => {
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const chosen = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService, tenantId: session.companyId, packageId }) : undefined;
      const pricing = chosen?.details.pricing;
      if (!pricing || pricing.mode !== PRICING_MODE.PROFILE || pricing.profiles.length === 0) return { context: { [CONTEXT_KEY.PRICE_STEP]: 'none', [CONTEXT_KEY.PRICE_OPTION]: null } };
      if (!hasAutomaticProfiles(pricing)) return { context: { [CONTEXT_KEY.PRICE_STEP]: 'manual' } };
      const guests = readNumber(context, CONTEXT_KEY.GUESTS) ?? 0;
      const party = { adults: readNumber(context, CONTEXT_KEY.ADULTS) ?? guests, children: readNumber(context, CONTEXT_KEY.CHILDREN) ?? 0 };
      const petAnswer = readText(context, CONTEXT_KEY.HAS_PET);
      if (petAnswer === undefined && canAskAboutPet({ pricing, party })) return { context: { [CONTEXT_KEY.PRICE_STEP]: 'pet' } };
      const profile = matchProfile({ pricing, party: { ...party, hasPet: petAnswer === 'yes' } });
      return { context: { [CONTEXT_KEY.PRICE_STEP]: profile ? 'none' : 'no_match', [CONTEXT_KEY.PRICE_OPTION]: profile?.key ?? null } };
    },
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
      const period = chosen && checkIn ? periodOf({ item: chosen, checkIn, checkOut: readText(context, CONTEXT_KEY.CHECK_OUT) }) : undefined;
      const checkOut = kindOf(context) === 'lodging' ? readText(context, CONTEXT_KEY.CHECK_OUT) : period?.checkOut ?? undefined;
      const estimate = chosen && checkIn ? estimatePrice({
        pricing: chosen.details.pricing, kind: chosen.category, checkIn, checkOut: period?.checkOut ?? null,
        optionKey: readText(context, CONTEXT_KEY.PRICE_OPTION) ?? null,
      }) : undefined;
      const isoDates = [checkIn, checkOut].filter((date): date is string => Boolean(date));
      const [occasions, place] = await Promise.all([loadOccasions({ services, tenantId, isoDates }), loadTenantPlace({ services, tenantId })]);
      const nights = checkIn && checkOut ? daysBetweenIso({ from: checkIn, to: checkOut }) : 0;
      const window = findPackageWindow(chosen);
      const windowNote = exceedsPackageWindow({ window, nights }) && window
        ? await botTexts.renderBotText({ tenantId, key: 'summary_window_note', variables: { windowFrom: window.fromName, windowTo: window.toName } })
        : undefined;
      const receipt = buildReservationSummaryText({
        context, item: chosen, kind: kindOf(context), occasions, address: place.address, ...(windowNote ? { windowNote } : {}),
        ...(estimate ? { estimate } : {}), ...(checkOut && kindOf(context) === 'event' ? { eventEnd: checkOut } : {}),
      });
      return { context: { [CONTEXT_KEY.RESERVATION_RECEIPT]: receipt } };
    },
    [FLOW_ACTION.CREATE_RESERVATION_REQUEST]: async ({ node, session, context }) => {
      const kind = kindOf(context);
      const parsed = reservationRequestInputSchema.safeParse({
        checkIn: readText(context, CONTEXT_KEY.CHECK_IN), checkOut: kind === 'lodging' ? readText(context, CONTEXT_KEY.CHECK_OUT) ?? null : null,
        guests: readNumber(context, CONTEXT_KEY.GUESTS), guestName: readText(context, CONTEXT_KEY.GUEST_NAME), notes: readText(context, CONTEXT_KEY.NOTES) ?? '',
      });
      if (!parsed.success) return { next: String(node.actionParams?.['whenIncomplete'] ?? '') };
      const { checkIn, checkOut, guests, guestName, notes } = parsed.data;
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID) ?? null;
      const priceOptionKey = readText(context, CONTEXT_KEY.PRICE_OPTION) ?? null;
      const reservation = await reservationsService.create({
        tenantId: session.companyId, channel: 'whatsapp',
        input: {
          kind, packageId: packageId === UNKNOWN_PACKAGE_ID ? null : packageId, guestName, priceOptionKey, hasPet: readText(context, CONTEXT_KEY.HAS_PET) === 'yes',
          // "+" keeps the number as WhatsApp sent it (simulator numbers start with 0).
          guestPhone: `+${session.whatsappNumber}`, guestEmail: null, checkIn, checkOut, guests, notes, ...partyOfContext({ context, keys: PARTY_CONTEXT.RESERVATION }),
          ...occasionOfContext(context),
        },
      });
      const claimToken = await reservationClaimsService.issue({ tenantId: session.companyId, reservationId: reservation.id });
      const confirmation = await botTexts.renderBotText({
        tenantId: session.companyId, key: 'reservation_confirmed',
        variables: { reservationCode: reservation.code, reservationClaimUrl: reservationClaimsService.buildLink(claimToken) },
      });
      return { context: {
        [CONTEXT_KEY.RESERVATION_CODE]: reservation.code, [CONTEXT_KEY.RESERVATION_CLAIM_URL]: reservationClaimsService.buildLink(claimToken),
        [botTextVariable('reservation_confirmed')]: confirmation,
      } };
    },
  };
}
