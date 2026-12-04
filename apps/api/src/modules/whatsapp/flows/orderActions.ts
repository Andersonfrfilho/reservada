// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowAnswerValidator } from '@adatechnology/meta-whatsapp-module';
import { parseFlowInteger, type ConversationSession } from '@adatechnology/meta-whatsapp-contracts';

import { SidesWithoutDishError } from '@/modules/catalog/advanceOrders.service';
import { BirthDateRequiredError, MinimumAgeNotMetError, StayingGuestsOnlyError } from '@/shared/errors/AppError';
import { formatMoney } from '@/shared/text/formatters';
import { describeIsoDate, parseClockTime } from '@/shared/time/dates';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { botTextVariable } from '@/modules/notification/templates.constant';

import { MAXIMUM_ORDER_QUANTITY, advanceOrderInputSchema } from './actionInputs';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { EMAIL_KEYS_TO_CLEAR, readGuestEmail } from './emailActions';
import { loadOccasions } from './dateActions';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { loadTenantPlace } from './locationActions';
import { buildOrderSummaryText } from './summaryBuilders';
import { contactPhoneOf } from './contactPhoneActions';
import { availableItems, categoriesOf, failedCheck, listRow, pageOf, passedCheck, readNumber, readText } from './flowContext';


export type OrderLine = {
  readonly menuItemId: string; readonly name: string; readonly priceCents: number; readonly quantity: number;
  readonly includedSides?: number; readonly isSoldWithDish?: boolean;
};

const ORDER_KEYS_TO_CLEAR = [
  CONTEXT_KEY.ORDER_DATE, CONTEXT_KEY.ORDER_TIME, CONTEXT_KEY.PEOPLE, CONTEXT_KEY.ORDER_CATEGORY, CONTEXT_KEY.ORDER_ITEM_ID,
  CONTEXT_KEY.ORDER_ITEM_NAME, CONTEXT_KEY.ORDER_QUANTITY, CONTEXT_KEY.ORDER_CUSTOMER_NAME, CONTEXT_KEY.ORDER_CODE, CONTEXT_KEY.NOTES,
  CONTEXT_KEY.ORDER_RECEIPT, ...EMAIL_KEYS_TO_CLEAR,
];

function readLines(context: Readonly<Record<string, unknown>>): OrderLine[] {
  const value = context[CONTEXT_KEY.ORDER_ITEMS];
  return Array.isArray(value) ? (value as OrderLine[]) : [];
}

export function createOrderProviders(services: BotFlowServices): ChoiceProviders {
  const { menuItemsService } = services;
  async function itemsFor(params: { readonly session: ConversationSession; readonly context: Readonly<Record<string, unknown>> }) {
    const items = await menuItemsService.list({ tenantId: params.session.companyId, onlyAvailable: true });
    const date = readText(params.context, CONTEXT_KEY.ORDER_DATE);
    const time = readText(params.context, CONTEXT_KEY.ORDER_TIME);
    return availableItems({ items, ...(date ? { date } : {}), ...(time ? { time } : {}) });
  }
  return {
    [CHOICE_PROVIDER.ORDER_CATEGORIES]: async ({ session, context, page, pageSize }) => {
      const options = categoriesOf(await itemsFor({ session, context })).map((category) => listRow({ id: category, title: `🍽️ ${category}` }));
      return pageOf({ options, page, pageSize });
    },
    [CHOICE_PROVIDER.ORDER_ITEMS]: async ({ session, context, page, pageSize }) => {
      const category = readText(context, CONTEXT_KEY.ORDER_CATEGORY);
      const options = (await itemsFor({ session, context }))
        .filter((item) => item.category === category)
        .map((item) => listRow({ id: item.id, title: item.name, description: formatMoney(item.priceCents) }));
      return pageOf({ options, page, pageSize });
    },
  };
}

// The SDK's time question refuses a bare hour ("12"), so the node is a text question and this parses the answer
// (the next node stores HH:MM); it also refuses an hour when no dish is served then on that day.
export function createOrderTimeValidator(services: Pick<BotFlowServices, 'menuItemsService'>): FlowAnswerValidator {
  return async ({ companyId, node, answer, context }) => {
    if (node.contextKey !== CONTEXT_KEY.ORDER_TIME) return undefined;
    const time = parseClockTime(answer);
    if (!time) return { isValid: false };
    const items = await services.menuItemsService.list({ tenantId: companyId, onlyAvailable: true });
    const date = readText(context, CONTEXT_KEY.ORDER_DATE);
    const isServed = availableItems({ items, time, ...(date ? { date } : {}) }).length > 0;
    return isServed ? undefined : { isValid: false };
  };
}

export function createOrderActions(services: BotFlowServices): FlowActions {
  const { menuItemsService, contactsRepository, advanceOrdersService, database, botTexts } = services;
  const findItem = async (params: { readonly tenantId: string; readonly menuItemId: string | undefined }) =>
    (await menuItemsService.list({ tenantId: params.tenantId, onlyAvailable: true })).find((item) => item.id === params.menuItemId);
  return {
    // From "Minha reserva" the stay keeps the name, the people and the days it brought; the preset is consumed here so a later order starts clean.
    [FLOW_ACTION.START_ORDER]: async ({ context }) => {
      const isStay = context[CONTEXT_KEY.ORDER_STAY_PRESET] === true;
      const cleared = isStay
        ? ORDER_KEYS_TO_CLEAR.filter((key) => key !== CONTEXT_KEY.ORDER_CUSTOMER_NAME && key !== CONTEXT_KEY.PEOPLE)
        : [...ORDER_KEYS_TO_CLEAR, CONTEXT_KEY.ORDER_RESERVATION_ID, CONTEXT_KEY.ORDER_STAY_DAYS];
      return { context: {
        ...Object.fromEntries(cleared.map((key) => [key, null])), [CONTEXT_KEY.ORDER_ITEMS]: [], [CONTEXT_KEY.INVALID_COUNT]: 0,
        [CONTEXT_KEY.ORDER_STAY_PRESET]: false, [CONTEXT_KEY.ORDER_STAY_ACTIVE]: isStay,
      } };
    },
    [FLOW_ACTION.NORMALIZE_ORDER_TIME]: async ({ context }) => ({
      context: { [CONTEXT_KEY.ORDER_TIME]: parseClockTime(readText(context, CONTEXT_KEY.ORDER_TIME) ?? '') ?? null },
    }),
    [FLOW_ACTION.PREPARE_QUANTITY]: async ({ node, session, context }) => {
      const item = await findItem({ tenantId: session.companyId, menuItemId: readText(context, CONTEXT_KEY.ORDER_ITEM_ID) });
      if (!item) return { next: String(node.actionParams?.['whenMissing'] ?? '') };
      const question = await botTexts.renderBotText({ tenantId: session.companyId, key: 'order_ask_quantity', variables: { orderItemName: item.name } });
      return { context: { [CONTEXT_KEY.ORDER_ITEM_NAME]: item.name, [botTextVariable('order_ask_quantity')]: question } };
    },
    [FLOW_ACTION.ADD_ORDER_ITEM]: async ({ session, context }) => {
      const quantity = parseFlowInteger(String(context[CONTEXT_KEY.ORDER_QUANTITY] ?? ''));
      const item = await findItem({ tenantId: session.companyId, menuItemId: readText(context, CONTEXT_KEY.ORDER_ITEM_ID) });
      if (!item || !quantity || quantity < 1 || quantity > MAXIMUM_ORDER_QUANTITY) return { context: failedCheck(context) };
      const others = readLines(context).filter((line) => line.menuItemId !== item.id);
      const line: OrderLine = { menuItemId: item.id, name: item.name, priceCents: item.priceCents, quantity, includedSides: item.includedSides, isSoldWithDish: item.isSoldWithDish };
      return { context: passedCheck({ [CONTEXT_KEY.ORDER_ITEMS]: [...others, line], [CONTEXT_KEY.ORDER_QUANTITY]: quantity }) };
    },
    [FLOW_ACTION.RESOLVE_ORDER_NAME]: async ({ session, context }) => {
      if (readText(context, CONTEXT_KEY.ORDER_CUSTOMER_NAME)) return { context: { [CONTEXT_KEY.CHECK_PASSED]: true } };
      const name = await contactsRepository.findName({ executor: database, tenantId: session.companyId, phone: session.whatsappNumber });
      return { context: name ? passedCheck({ [CONTEXT_KEY.ORDER_CUSTOMER_NAME]: name }) : { [CONTEXT_KEY.CHECK_PASSED]: false } };
    },
    [FLOW_ACTION.BUILD_ORDER_SUMMARY]: async ({ session, context }) => {
      const date = readText(context, CONTEXT_KEY.ORDER_DATE);
      const [occasions, place] = await Promise.all([
        loadOccasions({ services, tenantId: session.companyId, isoDates: date ? [date] : [] }), loadTenantPlace({ services, tenantId: session.companyId }),
      ]);
      return { context: { [CONTEXT_KEY.ORDER_RECEIPT]: buildOrderSummaryText({ context, lines: readLines(context), occasions, address: place.address }) } };
    },
    [FLOW_ACTION.CREATE_ADVANCE_ORDER]: async ({ node, session, context }) => {
      const parsed = advanceOrderInputSchema.safeParse({
        scheduledFor: readText(context, CONTEXT_KEY.ORDER_DATE), scheduledTime: readText(context, CONTEXT_KEY.ORDER_TIME),
        people: readNumber(context, CONTEXT_KEY.PEOPLE), customerName: readText(context, CONTEXT_KEY.ORDER_CUSTOMER_NAME),
        notes: readText(context, CONTEXT_KEY.NOTES) ?? '',
        lines: readLines(context).map((line) => ({ menuItemId: line.menuItemId, quantity: line.quantity })),
      });
      if (!parsed.success) return { next: String(node.actionParams?.['whenIncomplete'] ?? '') };
      const { scheduledFor, scheduledTime, people, customerName, notes, lines } = parsed.data;
      const stayReservationId = readText(context, CONTEXT_KEY.ORDER_RESERVATION_ID);
      const contact = await contactsRepository.upsert({
        executor: database, tenantId: session.companyId, phone: contactPhoneOf({ whatsappNumber: session.whatsappNumber, context }), isInternationalDigits: true,
      });
      const whenFailed = String(node.actionParams?.['whenFailed'] ?? '');
      const order = await advanceOrdersService.create({
        executor: database, tenantId: session.companyId, contactId: contact.id, conversationId: session.id, customerName, guestEmail: readGuestEmail(context), locale: currentBotLocale(),
        scheduledFor, scheduledTime, people, notes, items: lines,
        ...(context[CONTEXT_KEY.ORDER_STAY_ACTIVE] === true && stayReservationId ? { reservationId: stayReservationId } : {}),
      }).catch((error: unknown) => {
        if (whenFailed !== '' && isEligibilityRefusal(error)) return error;
        throw error;
      });
      if (order instanceof Error) return { context: { [CONTEXT_KEY.ORDER_ERROR]: refusalText(order) }, next: whenFailed };
      await advanceOrdersService.announceCreated({ tenantId: session.companyId, orderId: order.id });
      const confirmation = await botTexts.renderBotText({ tenantId: session.companyId, key: 'order_confirmed', variables: { orderCode: order.code } });
      return { context: { [CONTEXT_KEY.ORDER_CODE]: order.code, [botTextVariable('order_confirmed')]: confirmation } };
    },
  };
}

type EligibilityRefusal = BirthDateRequiredError | MinimumAgeNotMetError | StayingGuestsOnlyError | SidesWithoutDishError;

function isEligibilityRefusal(error: unknown): error is EligibilityRefusal {
  return error instanceof BirthDateRequiredError || error instanceof MinimumAgeNotMetError || error instanceof StayingGuestsOnlyError || error instanceof SidesWithoutDishError;
}

// The bot has no birth date to ask for: it points to the site, where the date is asked inline.
function refusalText(error: EligibilityRefusal): string {
  if (error instanceof BirthDateRequiredError) return `${error.message}. Peça pelo site ou fale com a equipe para registrar a sua data de nascimento.`;
  return error.message;
}
