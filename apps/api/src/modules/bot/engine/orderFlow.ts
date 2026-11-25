// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatMoney } from '@/shared/text/formatters';
import { describeIsoDate, minutesFromTime, weekdayOf } from '@/shared/time/dates';

import type { BotTextKey } from '../shared/botTexts.constant';
import { WHATSAPP_CHOICE_LIMIT } from '../shared/menuActions.constant';
import { STATE, anythingElseMessage, invalidAnswer, say, withoutCounters } from './commonReplies';
import type { BotContext, BotMenuItem, ConversationData, InboundInput, OutgoingMessage, StepParams, StepResult } from './engine.types';
import { readDate, readGuests, readName, readNotes, readPositiveInteger, readTime } from './inputReaders';
import { COMMON_OPTION, REPLY_ID, buttonsMessage, listMessage, parseMorePage, textMessage } from './messageBuilders';

export const ORDER_STATE = {
  DATE: 'order.date', TIME: 'order.time', PEOPLE: 'order.people', CATEGORY: 'order.category', ITEM: 'order.item', QUANTITY: 'order.quantity',
  MORE: 'order.more', NOTES: 'order.notes', NAME: 'order.name', CONFIRM: 'order.confirm',
} as const;
const MAXIMUM_QUANTITY = 50;
const ITEMS_MORE_PREFIX = 'order-items';

type OrderLine = { readonly menuItemId: string; readonly name: string; readonly priceCents: number; readonly quantity: number };
type OrderDraft = {
  date?: string; time?: string; people?: number; category?: string; items?: OrderLine[]; pendingItemId?: string; notes?: string; name?: string;
};
type Outcome = { readonly invalid: BotTextKey } | 'submit' | { readonly draft: OrderDraft; readonly next: string; readonly prefix?: OutgoingMessage[] };

const draftOf = (data: ConversationData): OrderDraft => (data['order'] as OrderDraft | undefined) ?? {};
const isReply = (input: InboundInput, replyId: string): boolean => input.kind === 'reply' && input.replyId === replyId;

export function availableItems(params: { readonly items: readonly BotMenuItem[]; readonly draft: OrderDraft }): BotMenuItem[] {
  const { date, time } = params.draft;
  return params.items.filter((item) => {
    if (date && !item.weekdays.includes(weekdayOf(date))) return false;
    if (!time || !item.serveFrom || !item.serveUntil) return true;
    const minutes = minutesFromTime(time);
    return minutes >= minutesFromTime(item.serveFrom) && minutes <= minutesFromTime(item.serveUntil);
  });
}

export async function startOrder(params: { readonly context: BotContext; readonly data: ConversationData }): Promise<StepResult> {
  const intro = textMessage(say({ context: params.context, key: 'order_intro' }));
  return ask({ context: params.context, data: { order: {} }, state: ORDER_STATE.DATE, prefix: [intro] });
}

async function ask(params: { context: BotContext; data: ConversationData; state: string; prefix?: readonly OutgoingMessage[]; page?: number }): Promise<StepResult> {
  const question = await questionFor(params);
  return { replies: [...(params.prefix ?? []), question], state: params.state, data: params.data };
}

async function questionFor(params: { context: BotContext; data: ConversationData; state: string; page?: number }): Promise<OutgoingMessage> {
  const { context } = params;
  const draft = draftOf(params.data);
  switch (params.state) {
    case ORDER_STATE.DATE:
      return buttonsMessage({ body: say({ context, key: 'order_ask_date' }), options: [
        { id: REPLY_ID.DATE_TODAY, title: '📅 Hoje' }, { id: REPLY_ID.DATE_TOMORROW, title: '📅 Amanhã' },
      ] });
    case ORDER_STATE.TIME: return textMessage(say({ context, key: 'order_ask_time' }));
    case ORDER_STATE.PEOPLE: return textMessage(say({ context, key: 'order_ask_people' }));
    case ORDER_STATE.CATEGORY: {
      const categories = categoriesOf(availableItems({ items: await context.ports.listMenuItems(), draft }));
      return listMessage({
        body: say({ context, key: 'order_pick_item' }), buttonText: 'Ver categorias',
        options: categories.map((category) => ({ id: `${REPLY_ID.CATEGORY_PREFIX}${category}`, title: `🍽️ ${category}` })),
      });
    }
    case ORDER_STATE.ITEM: {
      const items = availableItems({ items: await context.ports.listMenuItems(), draft })
        .filter((item) => !draft.category || item.category === draft.category);
      return listMessage({
        body: say({ context, key: 'order_pick_item' }), buttonText: 'Ver pratos', page: params.page ?? 0, morePrefix: ITEMS_MORE_PREFIX,
        options: items.map((item) => ({ id: `${REPLY_ID.ITEM_PREFIX}${item.id}`, title: item.name, description: formatMoney(item.priceCents) })),
      });
    }
    case ORDER_STATE.QUANTITY: {
      const item = (await context.ports.listMenuItems()).find((candidate) => candidate.id === draft.pendingItemId);
      return buttonsMessage({ body: say({ context, key: 'order_ask_quantity', values: { prato: item?.name ?? 'este prato' } }), options: [1, 2, 3]
        .map((quantity) => ({ id: `${REPLY_ID.QUANTITY_PREFIX}${quantity}`, title: `🍽️ ${quantity}` })) });
    }
    case ORDER_STATE.MORE:
      return buttonsMessage({ body: say({ context, key: 'order_more' }), options: [
        { id: REPLY_ID.ORDER_ADD, title: '➕ Adicionar prato' }, { id: REPLY_ID.ORDER_FINISH, title: '✅ Finalizar pedido' }, COMMON_OPTION.CANCEL,
      ] });
    case ORDER_STATE.NOTES: return buttonsMessage({ body: say({ context, key: 'order_ask_notes' }), options: [COMMON_OPTION.SKIP] });
    case ORDER_STATE.NAME: return textMessage(say({ context, key: 'reservation_ask_name' }));
    default:
      return buttonsMessage({ body: buildOrderSummary(draft), options: [
        { id: REPLY_ID.CONFIRM, title: '✅ Confirmar pedido' }, COMMON_OPTION.RESTART, COMMON_OPTION.CANCEL,
      ] });
  }
}

export function buildOrderSummary(draft: OrderDraft): string {
  const items = draft.items ?? [];
  const total = items.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
  const lines = ['Confere seu pedido 👇', ''];
  if (draft.date) lines.push(`📅 ${describeIsoDate(draft.date)} às ${draft.time ?? ''}`);
  if (draft.people) lines.push(`👥 ${draft.people} ${draft.people === 1 ? 'pessoa' : 'pessoas'}`);
  for (const line of items) lines.push(`• ${line.quantity}x ${line.name} — ${formatMoney(line.priceCents * line.quantity)}`);
  lines.push(`💰 Total: *${formatMoney(total)}* (pago no sítio)`);
  if (draft.notes) lines.push(`📝 ${draft.notes}`);
  return lines.join('\n');
}

export async function handleOrder(params: StepParams): Promise<StepResult> {
  const { input, context, state, data } = params;
  if (isReply(input, REPLY_ID.CANCEL)) {
    return { replies: [textMessage(say({ context, key: 'flow_cancelled' })), anythingElseMessage(context)], state: STATE.MENU, data: {} };
  }
  if (isReply(input, REPLY_ID.RESTART)) return startOrder({ context, data: {} });
  const page = input.kind === 'reply' ? parseMorePage({ replyId: input.replyId, prefix: ITEMS_MORE_PREFIX }) : undefined;
  if (page !== undefined) return ask({ context, data, state: ORDER_STATE.ITEM, page });
  const outcome = await applyAnswer({ input, context, state, draft: draftOf(data) });
  if (outcome === 'submit') return submit({ context, draft: draftOf(data) });
  if ('invalid' in outcome) {
    return invalidAnswer({ context, state, data, key: outcome.invalid, reask: await questionFor({ context, data, state }) });
  }
  return ask({ context, data: { ...withoutCounters(data), order: outcome.draft }, state: outcome.next, prefix: outcome.prefix ?? [] });
}

async function applyAnswer(params: { input: InboundInput; context: BotContext; state: string; draft: OrderDraft }): Promise<Outcome> {
  const { input, context, state, draft } = params;
  switch (state) {
    case ORDER_STATE.DATE: return applyDate({ input, context, draft });
    case ORDER_STATE.TIME: return applyTime({ input, context, draft });
    case ORDER_STATE.PEOPLE: {
      const people = readGuests(input);
      return people ? { draft: { ...draft, people }, next: await itemStepFor({ context, draft }) } : { invalid: 'invalid_number' };
    }
    case ORDER_STATE.CATEGORY: {
      const category = input.kind === 'reply' && input.replyId.startsWith(REPLY_ID.CATEGORY_PREFIX) ? input.replyId.slice(REPLY_ID.CATEGORY_PREFIX.length) : undefined;
      const categories = categoriesOf(availableItems({ items: await context.ports.listMenuItems(), draft }));
      return category && categories.includes(category) ? { draft: { ...draft, category }, next: ORDER_STATE.ITEM } : { invalid: 'fallback' };
    }
    case ORDER_STATE.ITEM: return applyItem({ input, context, draft });
    case ORDER_STATE.QUANTITY: return applyQuantity({ input, context, draft });
    case ORDER_STATE.MORE:
      if (isReply(input, REPLY_ID.ORDER_ADD)) return { draft, next: await itemStepFor({ context, draft }) };
      if (isReply(input, REPLY_ID.ORDER_FINISH)) return { draft, next: ORDER_STATE.NOTES };
      return { invalid: 'fallback' };
    case ORDER_STATE.NOTES: {
      const notes = readNotes(input);
      if (notes === undefined) return { invalid: 'fallback' };
      return { draft: { ...draft, notes }, next: context.contactName ? ORDER_STATE.CONFIRM : ORDER_STATE.NAME };
    }
    case ORDER_STATE.NAME: {
      const name = readName({ input, context });
      return name ? { draft: { ...draft, name }, next: ORDER_STATE.CONFIRM } : { invalid: 'fallback' };
    }
    default: return isReply(input, REPLY_ID.CONFIRM) ? 'submit' : { invalid: 'fallback' };
  }
}

function categoriesOf(items: readonly BotMenuItem[]): string[] {
  return [...new Set(items.map((item) => item.category))].slice(0, WHATSAPP_CHOICE_LIMIT.LIST_ROWS);
}

async function itemStepFor(params: { readonly context: BotContext; readonly draft: OrderDraft }): Promise<string> {
  const items = availableItems({ items: await params.context.ports.listMenuItems(), draft: params.draft });
  return items.length > WHATSAPP_CHOICE_LIMIT.LIST_ROWS && categoriesOf(items).length > 1 ? ORDER_STATE.CATEGORY : ORDER_STATE.ITEM;
}

async function applyDate(params: { input: InboundInput; context: BotContext; draft: OrderDraft }): Promise<Outcome> {
  const date = readDate(params);
  if (typeof date !== 'string') return date;
  const items = availableItems({ items: await params.context.ports.listMenuItems(), draft: { date } });
  if (items.length === 0) return { invalid: 'order_no_items_day' };
  return { draft: { ...params.draft, date, items: [] }, next: ORDER_STATE.TIME };
}

async function applyTime(params: { input: InboundInput; context: BotContext; draft: OrderDraft }): Promise<Outcome> {
  const time = readTime(params.input);
  if (!time) return { invalid: 'invalid_time' };
  const draft = { ...params.draft, time };
  const items = availableItems({ items: await params.context.ports.listMenuItems(), draft });
  return items.length > 0 ? { draft, next: ORDER_STATE.PEOPLE } : { invalid: 'invalid_time' };
}

async function applyItem(params: { input: InboundInput; context: BotContext; draft: OrderDraft }): Promise<Outcome> {
  const { input, context, draft } = params;
  if (input.kind !== 'reply' || !input.replyId.startsWith(REPLY_ID.ITEM_PREFIX)) return { invalid: 'fallback' };
  const itemId = input.replyId.slice(REPLY_ID.ITEM_PREFIX.length);
  const item = availableItems({ items: await context.ports.listMenuItems(), draft }).find((candidate) => candidate.id === itemId);
  return item ? { draft: { ...draft, pendingItemId: item.id }, next: ORDER_STATE.QUANTITY } : { invalid: 'fallback' };
}

async function applyQuantity(params: { input: InboundInput; context: BotContext; draft: OrderDraft }): Promise<Outcome> {
  const { input, context, draft } = params;
  const quantity = readPositiveInteger({ input, maximum: MAXIMUM_QUANTITY });
  if (!quantity) return { invalid: 'invalid_number' };
  const { pendingItemId, ...rest } = draft;
  const item = (await context.ports.listMenuItems()).find((candidate) => candidate.id === pendingItemId);
  if (!item) return { draft: rest, next: ORDER_STATE.ITEM };
  const others = (draft.items ?? []).filter((line) => line.menuItemId !== item.id);
  const items = [...others, { menuItemId: item.id, name: item.name, priceCents: item.priceCents, quantity }];
  return { draft: { ...rest, items }, next: ORDER_STATE.MORE };
}

async function submit(params: { readonly context: BotContext; readonly draft: OrderDraft }): Promise<StepResult> {
  const { context, draft } = params;
  const customerName = draft.name ?? context.contactName ?? '';
  if (!draft.date || !draft.time || !draft.people || !draft.items?.length || !customerName) return startOrder({ context, data: {} });
  const { code } = await context.ports.createOrder({
    customerName, scheduledFor: draft.date, scheduledTime: draft.time, people: draft.people, notes: draft.notes ?? '',
    items: draft.items.map((line) => ({ menuItemId: line.menuItemId, quantity: line.quantity })),
  });
  return {
    replies: [textMessage(say({ context, key: 'order_confirmed', values: { codigo: code } })), anythingElseMessage(context)],
    state: STATE.MENU,
    data: { lastOrderCode: code },
  };
}
