// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatMoney } from '@/shared/text/formatters';

import { WHATSAPP_CHOICE_LIMIT } from '../shared/menuActions.constant';
import { fallback, say } from './commonReplies';
import type { BotContext, BotPackage, ConversationData, StepParams, StepResult } from './engine.types';
import { COMMON_OPTION, REPLY_ID, buttonsMessage, listMessage, parseMorePage, textMessage } from './messageBuilders';
import { startReservation } from './reservationFlow';

export const PACKAGES_STATE = 'packages';
type PackageCategory = BotPackage['category'];
export const CATEGORY_EMOJI: Readonly<Record<PackageCategory, string>> = { lodging: '🏡', event: '🎉' };

export function describePackagePrice(params: { readonly context: BotContext; readonly item: BotPackage }): string {
  if (params.item.priceCents === null) return say({ context: params.context, key: 'package_quote_only' });
  const price = formatMoney(params.item.priceCents);
  return params.item.priceNote ? `${price} · ${params.item.priceNote}` : price;
}

export async function startPackages(params: {
  readonly context: BotContext;
  readonly category: PackageCategory;
  readonly page?: number;
}): Promise<StepResult> {
  const { context, category } = params;
  const items = await context.ports.listPackages(category);
  if (items.length === 0) {
    return {
      replies: [buttonsMessage({ body: say({ context, key: 'packages_empty' }), options: [COMMON_OPTION.HUMAN, COMMON_OPTION.MENU] })],
      state: PACKAGES_STATE,
      data: { category },
    };
  }
  const intro = say({ context, key: category === 'lodging' ? 'lodging_intro' : 'event_intro' });
  const options = items.map((item) => ({
    id: `${REPLY_ID.PACKAGE_PREFIX}${item.id}`,
    title: `${CATEGORY_EMOJI[category]} ${item.name}`,
    description: describePackagePrice({ context, item }),
  }));
  const isFewOptions = options.length <= WHATSAPP_CHOICE_LIMIT.BUTTONS && params.page === undefined;
  const message = isFewOptions
    ? buttonsMessage({ body: `${intro}\n\n${items.map((item) => `• *${item.name}* — ${describePackagePrice({ context, item })}`).join('\n')}`, options })
    : listMessage({ body: intro, buttonText: 'Ver pacotes', options, page: params.page ?? 0, morePrefix: `pkgs-${category}` });
  return { replies: [message], state: PACKAGES_STATE, data: { category } };
}

export async function handlePackages(params: StepParams): Promise<StepResult> {
  const { input, context, data } = params;
  if (input.kind !== 'reply') return fallback({ context, data });
  const category = (data['category'] === 'event' ? 'event' : 'lodging') as PackageCategory;
  const page = parseMorePage({ replyId: input.replyId, prefix: `pkgs-${category}` });
  if (page !== undefined) return startPackages({ context, category, page });
  if (input.replyId.startsWith(REPLY_ID.PACKAGE_CATEGORY_PREFIX)) return startPackages({ context, category });
  if (input.replyId.startsWith(REPLY_ID.RESERVE_PACKAGE_PREFIX)) {
    const packageId = input.replyId.slice(REPLY_ID.RESERVE_PACKAGE_PREFIX.length);
    const item = (await context.ports.listPackages(category)).find((candidate) => candidate.id === packageId);
    return startReservation({ context, data: {}, preset: item ? { kind: item.category, packageId: item.id, packageName: item.name } : undefined });
  }
  if (input.replyId.startsWith(REPLY_ID.PACKAGE_PREFIX)) {
    return showPackageDetails({ context, data, packageId: input.replyId.slice(REPLY_ID.PACKAGE_PREFIX.length), category });
  }
  return fallback({ context, data });
}

async function showPackageDetails(params: {
  readonly context: BotContext;
  readonly data: ConversationData;
  readonly packageId: string;
  readonly category: PackageCategory;
}): Promise<StepResult> {
  const { context } = params;
  const item = (await context.ports.listPackages(params.category)).find((candidate) => candidate.id === params.packageId);
  if (!item) return startPackages({ context, category: params.category });
  return {
    replies: [
      textMessage(buildPackageDescription({ context, item })),
      buttonsMessage({
        body: 'Gostou? Posso anotar um pedido de reserva para você 😊',
        options: [
          { id: `${REPLY_ID.RESERVE_PACKAGE_PREFIX}${item.id}`, title: '📝 Quero reservar' },
          { id: `${REPLY_ID.PACKAGE_CATEGORY_PREFIX}${item.category}`, title: '📦 Outros pacotes' },
          COMMON_OPTION.HUMAN,
        ],
      }),
    ],
    state: PACKAGES_STATE,
    data: { category: item.category, packageId: item.id },
  };
}

function buildPackageDescription(params: { readonly context: BotContext; readonly item: BotPackage }): string {
  const { item } = params;
  const lines = [`*${item.name}*`, `💰 ${describePackagePrice(params)}`];
  if (item.capacity) lines.push(`👥 ${item.capacity}`);
  if (item.includes) lines.push('', item.includes);
  if (item.notes) lines.push('', `_${item.notes}_`);
  return lines.join('\n');
}
