// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageCategory } from '@/modules/catalog/packages.service';
import { botTextVariable } from '@/modules/notification/templates.constant';
import { truncate } from '@/shared/text/normalizeText';
import { formatMoney } from '@/shared/text/formatters';
import { describeIsoDate } from '@/shared/time/dates';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { listRow, pageOf, passedCheck, pluralize, readNumber, readText } from './flowContext';

const UNKNOWN_PACKAGE_ID = 'none';
const BUTTON_TITLE_LIMIT = 20;
const BUTTON_EMOJI_SPACE = 3;
const KIND_LABEL: Readonly<Record<PackageCategory, string>> = { lodging: 'Hospedagem', event: 'Evento' };
const PRICE_ON_REQUEST = 'Valor sob consulta';

// Receipt in the approved prototype format: "Label: value" per line, after the "*Resumo da reserva*" header.
export function buildReservationReceipt(params: { readonly context: Readonly<Record<string, unknown>>; readonly priceCents: number | null }): string {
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
    ['Valor', params.priceCents === null ? PRICE_ON_REQUEST : formatMoney(params.priceCents)],
    ['Observação', notes ?? undefined],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1])).map(([label, value]) => `${label}: ${value}`).join('\n');
}

const RESERVATION_KEYS_TO_CLEAR = [
  CONTEXT_KEY.RESERVATION_KIND, CONTEXT_KEY.PACKAGE_ID, CONTEXT_KEY.PACKAGE_NAME, CONTEXT_KEY.CHECK_IN, CONTEXT_KEY.CHECK_OUT,
  CONTEXT_KEY.GUESTS, CONTEXT_KEY.GUEST_NAME, CONTEXT_KEY.NOTES, CONTEXT_KEY.RESERVATION_RECEIPT, CONTEXT_KEY.RESERVATION_CODE,
];

const kindOf = (context: Readonly<Record<string, unknown>>): PackageCategory =>
  (context[CONTEXT_KEY.RESERVATION_KIND] === 'event' ? 'event' : 'lodging');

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
  const { packagesService, contactsRepository, reservationsService, database, botTexts } = services;
  const contactName = (params: { readonly tenantId: string; readonly phone: string }) =>
    contactsRepository.findName({ executor: database, ...params });
  return {
    // Coming from "Quero reservar" keeps the package already chosen; otherwise starts clean.
    [FLOW_ACTION.START_RESERVATION]: async ({ context }) => {
      const isPreset = context[CONTEXT_KEY.RESERVATION_PRESET] === true && Boolean(readText(context, CONTEXT_KEY.PACKAGE_ID));
      const kept: readonly string[] = isPreset ? [CONTEXT_KEY.RESERVATION_KIND, CONTEXT_KEY.PACKAGE_ID, CONTEXT_KEY.PACKAGE_NAME] : [];
      const cleared = RESERVATION_KEYS_TO_CLEAR.filter((key) => !kept.includes(key));
      return { context: {
        ...Object.fromEntries(cleared.map((key) => [key, null])),
        [CONTEXT_KEY.RESERVATION_PRESET]: false, [CONTEXT_KEY.PRESET_APPLIED]: isPreset, [CONTEXT_KEY.INVALID_COUNT]: 0,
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
        ? await packagesService.findById({ tenantId: session.companyId, packageId }).catch(() => undefined)
        : undefined;
      return { context: { [CONTEXT_KEY.RESERVATION_RECEIPT]: buildReservationReceipt({ context, priceCents: chosen?.priceCents ?? null }) } };
    },
    [FLOW_ACTION.CREATE_RESERVATION_REQUEST]: async ({ node, session, context }) => {
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const guests = readNumber(context, CONTEXT_KEY.GUESTS);
      const guestName = readText(context, CONTEXT_KEY.GUEST_NAME);
      if (!checkIn || !guests || !guestName) return { next: String(node.actionParams?.['whenIncomplete'] ?? '') };
      const kind = kindOf(context);
      const reservation = await reservationsService.create({
        tenantId: session.companyId, channel: 'whatsapp',
        input: {
          kind, packageId: readText(context, CONTEXT_KEY.PACKAGE_ID) ?? null, guestName,
          // "+" keeps the number as WhatsApp sent it (simulator numbers start with 0).
          guestPhone: `+${session.whatsappNumber}`, guestEmail: null, checkIn,
          checkOut: kind === 'lodging' ? readText(context, CONTEXT_KEY.CHECK_OUT) ?? null : null,
          guests, notes: readText(context, CONTEXT_KEY.NOTES) ?? '',
        },
      });
      const confirmation = await botTexts.renderBotText({ tenantId: session.companyId, key: 'reservation_confirmed', variables: { reservationCode: reservation.code } });
      return { context: { [CONTEXT_KEY.RESERVATION_CODE]: reservation.code, [botTextVariable('reservation_confirmed')]: confirmation } };
    },
  };
}
