// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowAnswerValidator } from '@adatechnology/meta-whatsapp-module';

import { parseGuestLimit } from '@/modules/catalog/packageCapacity';
import type { PackageCategory, PackageView } from '@/modules/catalog/packages.service';
import { botTextVariable } from '@/modules/notification/templates.constant';
import { NotFoundError } from '@/shared/errors/AppError';
import { truncate } from '@/shared/text/normalizeText';
import { formatMoney } from '@/shared/text/formatters';
import { describeIsoDate } from '@/shared/time/dates';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { reservationRequestInputSchema } from './actionInputs';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { listRow, pageOf, passedCheck, pluralize, readNumber, readText } from './flowContext';

const UNKNOWN_PACKAGE_ID = 'none';
const BUTTON_TITLE_LIMIT = 20;
const BUTTON_EMOJI_SPACE = 3;
const KIND_LABEL: Readonly<Record<PackageCategory, string>> = { lodging: 'Hospedagem', event: 'Evento' };
const PRICE_ON_REQUEST = 'Valor sob consulta';
const PER_NIGHT_NOTE = /noite|diária/i;
const FINAL_VALUE_NOTE = 'valor final confirmado pela equipe';

// The package price is a table price, not the total of the stay: the team confirms the final value.
function describePrice(params: { readonly priceCents: number | null; readonly priceNote: string }): string {
  if (params.priceCents === null) return PRICE_ON_REQUEST;
  const label = PER_NIGHT_NOTE.test(params.priceNote) ? 'Diária a partir de' : 'A partir de';
  return `${label} ${formatMoney(params.priceCents)} (${FINAL_VALUE_NOTE})`;
}

// Receipt in the approved prototype format: "Label: value" per line, after the "*Resumo da reserva*" header.
export function buildReservationReceipt(params: {
  readonly context: Readonly<Record<string, unknown>>;
  readonly priceCents: number | null;
  readonly priceNote?: string;
}): string {
  const { context } = params;
  const isEvent = kindOf(context) === 'event';
  const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
  const checkOut = readText(context, CONTEXT_KEY.CHECK_OUT);
  const guests = readNumber(context, CONTEXT_KEY.GUESTS) ?? 0;
  const notes = readText(context, CONTEXT_KEY.NOTES);
  const rows: [string, string | undefined][] = [
    ['Tipo', KIND_LABEL[kindOf(context)]],
    ['Pacote', readText(context, CONTEXT_KEY.PACKAGE_NAME) ?? 'A combinar'],
    [isEvent ? 'Data' : 'Entrada', checkIn ? describeIsoDate(checkIn) : undefined],
    ['Saída', !isEvent && checkOut ? describeIsoDate(checkOut) : undefined],
    [isEvent ? 'Convidados' : 'Hóspedes', `${guests} ${pluralize({ count: guests, one: 'pessoa', many: 'pessoas' })}`],
    ['Nome', readText(context, CONTEXT_KEY.GUEST_NAME)],
    ['Valor', describePrice({ priceCents: params.priceCents, priceNote: params.priceNote ?? '' })],
    ['Observação', notes ?? undefined],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1])).map(([label, value]) => `${label}: ${value}`).join('\n');
}

const RESERVATION_KEYS_TO_CLEAR = [
  CONTEXT_KEY.RESERVATION_KIND, CONTEXT_KEY.PACKAGE_ID, CONTEXT_KEY.PACKAGE_NAME, CONTEXT_KEY.CHECK_IN, CONTEXT_KEY.CHECK_OUT,
  CONTEXT_KEY.GUESTS, CONTEXT_KEY.GUEST_NAME, CONTEXT_KEY.NOTES, CONTEXT_KEY.RESERVATION_RECEIPT, CONTEXT_KEY.RESERVATION_CODE,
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

// The package is picked before the guests question; a number over what it holds is refused with the capacity in the retry text.
export function createGuestLimitValidator(services: Pick<BotFlowServices, 'packagesService' | 'botTexts'>): FlowAnswerValidator {
  return async ({ companyId, node, value, context }) => {
    const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
    if (node.contextKey !== CONTEXT_KEY.GUESTS || !packageId || packageId === UNKNOWN_PACKAGE_ID || typeof value !== 'number') return undefined;
    const chosen = await findPackageOrUndefined({ packagesService: services.packagesService, tenantId: companyId, packageId });
    const limit = chosen ? parseGuestLimit(chosen.capacity) : undefined;
    if (limit === undefined || value <= limit) return undefined;
    const message = await services.botTexts.renderBotText({ tenantId: companyId, key: 'over_capacity', variables: { capacity: String(limit) } });
    return { isValid: false, message };
  };
}

export function createReservationProviders(services: BotFlowServices): ChoiceProviders {
  return {
    [CHOICE_PROVIDER.RESERVATION_PACKAGES]: async ({ session, context, page, pageSize }) => {
      const items = await services.packagesService.list({ tenantId: session.companyId, onlyActive: true, category: kindOf(context) });
      const options = [
        ...items.map((item) => listRow({ id: item.id, title: `📦 ${item.name}` })),
        listRow({ id: UNKNOWN_PACKAGE_ID, title: '🤷 Ainda não sei' }),
      ];
      return pageOf({ options, page, pageSize });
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
        ...(isDatesKnown ? [CONTEXT_KEY.CHECK_IN, CONTEXT_KEY.CHECK_OUT, CONTEXT_KEY.GUESTS] : []),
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
    [FLOW_ACTION.BUILD_RESERVATION_SUMMARY]: async ({ session, context }) => {
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const chosen = packageId && packageId !== UNKNOWN_PACKAGE_ID
        ? await findPackageOrUndefined({ packagesService, tenantId: session.companyId, packageId })
        : undefined;
      return { context: { [CONTEXT_KEY.RESERVATION_RECEIPT]: buildReservationReceipt({ context, priceCents: chosen?.priceCents ?? null, priceNote: chosen?.priceNote ?? '' }) } };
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
      const reservation = await reservationsService.create({
        tenantId: session.companyId, channel: 'whatsapp',
        input: {
          kind, packageId, guestName,
          // "+" keeps the number as WhatsApp sent it (simulator numbers start with 0).
          guestPhone: `+${session.whatsappNumber}`, guestEmail: null, checkIn, checkOut, guests, notes,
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
