// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatMoney } from '@/shared/text/formatters';
import { WEEKDAY_NAMES } from '@/shared/time/dates';

import { WHATSAPP_CHOICE_LIMIT } from '../shared/menuActions.constant';
import { fallback, say } from './commonReplies';
import type { BotContext, BotMenuItem, ConversationData, OutgoingMessage, StepParams, StepResult } from './engine.types';
import { COMMON_OPTION, REPLY_ID, buttonsMessage, choiceMessage, textMessage } from './messageBuilders';
import { startOrder } from './orderFlow';

export const RESTAURANT_STATE = 'restaurant';
const ALL_WEEKDAYS = 7;

function categoriesOf(items: readonly BotMenuItem[]): string[] {
  return [...new Set(items.map((item) => item.category))];
}

export async function startRestaurant(context: BotContext): Promise<StepResult> {
  const items = await context.ports.listMenuItems();
  if (items.length === 0) {
    return {
      replies: [buttonsMessage({ body: say({ context, key: 'restaurant_empty' }), options: [COMMON_OPTION.HUMAN, COMMON_OPTION.MENU] })],
      state: RESTAURANT_STATE,
      data: {},
    };
  }
  const categories = categoriesOf(items);
  const firstCategory = categories[0];
  if (categories.length === 1 && firstCategory) return showCategory({ context, items, category: firstCategory, isOnlyCategory: true });
  const options = categories.map((category) => {
    const count = items.filter((item) => item.category === category).length;
    return { id: `${REPLY_ID.CATEGORY_PREFIX}${category}`, title: `🍽️ ${category}`, description: `${count} ${count === 1 ? 'opção' : 'opções'}` };
  });
  return {
    replies: [choiceMessage({ body: say({ context, key: 'restaurant_intro' }), buttonText: 'Ver categorias', options: options.slice(0, WHATSAPP_CHOICE_LIMIT.LIST_ROWS) })],
    state: RESTAURANT_STATE,
    data: {},
  };
}

export function describeServedDays(item: BotMenuItem): string {
  const parts: string[] = [];
  if (item.weekdays.length < ALL_WEEKDAYS) parts.push(item.weekdays.map((weekday) => WEEKDAY_NAMES[weekday]?.slice(0, 3)).join(', '));
  if (item.serveFrom && item.serveUntil) parts.push(`${item.serveFrom}–${item.serveUntil}`);
  return parts.join(' · ');
}

function itemLine(item: BotMenuItem): string {
  const served = describeServedDays(item);
  const lines = [`• *${item.name}* — ${formatMoney(item.priceCents)}`];
  if (item.description) lines.push(`  _${item.description}_`);
  if (served) lines.push(`  🗓️ ${served}`);
  return lines.join('\n');
}

function chunkLines(lines: readonly string[]): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const line of lines) {
    const candidate = current ? `${current}\n\n${line}` : line;
    if (candidate.length > WHATSAPP_CHOICE_LIMIT.BODY - 24 && current) {
      chunks.push(current);
      current = line;
      continue;
    }
    current = candidate;
  }
  if (current) chunks.push(current);
  return chunks;
}

function showCategory(params: {
  readonly context: BotContext;
  readonly items: readonly BotMenuItem[];
  readonly category: string;
  readonly isOnlyCategory: boolean;
}): StepResult {
  const categoryItems = params.items.filter((item) => item.category === params.category);
  const texts: OutgoingMessage[] = chunkLines([`*${params.category}* 🍽️`, ...categoryItems.map(itemLine)]).map(textMessage);
  const navigation = params.isOnlyCategory ? COMMON_OPTION.MENU : { id: REPLY_ID.RESTAURANT_MENU, title: '📋 Outras categorias' };
  const actions = buttonsMessage({
    body: 'Quer garantir seu prato? Faça um pedido antecipado e a cozinha prepara tudo para você 😋',
    options: [{ id: REPLY_ID.ORDER_START, title: '🍽️ Fazer pedido' }, navigation, COMMON_OPTION.HUMAN],
  });
  return { replies: [...texts, actions], state: RESTAURANT_STATE, data: { category: params.category } };
}

export async function handleRestaurant(params: StepParams): Promise<StepResult> {
  const { input, context, data } = params;
  if (input.kind !== 'reply') return fallback({ context, data });
  if (input.replyId === REPLY_ID.ORDER_START) return startOrder({ context, data: {} });
  if (input.replyId === REPLY_ID.RESTAURANT_MENU) return startRestaurant(context);
  if (input.replyId.startsWith(REPLY_ID.CATEGORY_PREFIX)) {
    const items = await context.ports.listMenuItems();
    const category = input.replyId.slice(REPLY_ID.CATEGORY_PREFIX.length);
    if (!categoriesOf(items).includes(category)) return startRestaurant(context);
    return showCategory({ context, items, category, isOnlyCategory: categoriesOf(items).length === 1 });
  }
  return fallback({ context, data: data as ConversationData });
}
