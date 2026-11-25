// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { truncate } from '@/shared/text/normalizeText';

import { WHATSAPP_CHOICE_LIMIT } from '../shared/menuActions.constant';
import type { ChoiceOption, OutgoingMessage } from './engine.types';

export const REPLY_ID = {
  MENU: 'nav:menu',
  HUMAN: 'nav:human',
  CANCEL: 'nav:cancel',
  RESTART: 'nav:restart',
  CONFIRM: 'nav:confirm',
  SKIP: 'nav:skip',
  YES: 'nav:yes',
  NO: 'nav:no',
  MORE_PREFIX: 'more:',
  MENU_OPTION_PREFIX: 'menu:',
  PACKAGE_PREFIX: 'pkg:',
  PACKAGE_CATEGORY_PREFIX: 'pkgs:',
  RESERVE_PACKAGE_PREFIX: 'reserve:',
  CATEGORY_PREFIX: 'cat:',
  ITEM_PREFIX: 'item:',
  FAQ_PREFIX: 'faq:',
  KIND_LODGING: 'kind:lodging',
  KIND_EVENT: 'kind:event',
  DATE_TODAY: 'date:today',
  DATE_TOMORROW: 'date:tomorrow',
  QUANTITY_PREFIX: 'qty:',
  ORDER_START: 'order:start',
  ORDER_ADD: 'order:add',
  ORDER_FINISH: 'order:finish',
  RESTAURANT_MENU: 'restaurant:menu',
  FAQ_LIST: 'faq:list',
  NAME_PROFILE: 'name:profile',
  PACKAGE_UNKNOWN: 'pkg:none',
} as const;

export const COMMON_OPTION = {
  MENU: { id: REPLY_ID.MENU, title: '📋 Ver menu' },
  HUMAN: { id: REPLY_ID.HUMAN, title: '🙋 Falar com a equipe' },
  CANCEL: { id: REPLY_ID.CANCEL, title: '❌ Cancelar' },
  RESTART: { id: REPLY_ID.RESTART, title: '✏️ Recomeçar' },
  SKIP: { id: REPLY_ID.SKIP, title: '⏭️ Sem observação' },
} as const;

export function textMessage(body: string): OutgoingMessage {
  return { kind: 'text', body: truncate(body, WHATSAPP_CHOICE_LIMIT.BODY) };
}

export function buttonsMessage(params: { readonly body: string; readonly options: readonly ChoiceOption[] }): OutgoingMessage {
  const options = params.options.slice(0, WHATSAPP_CHOICE_LIMIT.BUTTONS).map((option) => ({
    id: option.id,
    title: truncate(option.title, WHATSAPP_CHOICE_LIMIT.BUTTON_TITLE),
  }));
  return { kind: 'buttons', body: truncate(params.body, WHATSAPP_CHOICE_LIMIT.BODY), options };
}

export type ListMessageParams = {
  readonly body: string;
  readonly buttonText: string;
  readonly options: readonly ChoiceOption[];
  readonly page?: number;
  readonly morePrefix?: string;
};

export function choiceMessage(params: ListMessageParams): OutgoingMessage {
  if (params.options.length <= WHATSAPP_CHOICE_LIMIT.BUTTONS && params.page === undefined) {
    return buttonsMessage({ body: params.body, options: params.options });
  }
  return listMessage(params);
}

export function listMessage(params: ListMessageParams): OutgoingMessage {
  const page = params.page ?? 0;
  const fitsInOnePage = page === 0 && params.options.length <= WHATSAPP_CHOICE_LIMIT.LIST_ROWS;
  const pageSize = fitsInOnePage ? WHATSAPP_CHOICE_LIMIT.LIST_ROWS : WHATSAPP_CHOICE_LIMIT.LIST_ROWS - 1;
  const start = page * pageSize;
  const rows: ChoiceOption[] = params.options.slice(start, start + pageSize).map(toListRow);
  const hasMore = start + pageSize < params.options.length;
  if (hasMore && params.morePrefix) rows.push({ id: `${REPLY_ID.MORE_PREFIX}${params.morePrefix}:${page + 1}`, title: '➡️ Ver mais opções' });
  return {
    kind: 'list',
    body: truncate(params.body, WHATSAPP_CHOICE_LIMIT.BODY),
    buttonText: truncate(params.buttonText, WHATSAPP_CHOICE_LIMIT.LIST_BUTTON_TEXT),
    options: rows,
  };
}

function toListRow(option: ChoiceOption): ChoiceOption {
  const row: ChoiceOption = { id: option.id, title: truncate(option.title, WHATSAPP_CHOICE_LIMIT.LIST_ROW_TITLE) };
  if (!option.description) return row;
  return { ...row, description: truncate(option.description, WHATSAPP_CHOICE_LIMIT.LIST_ROW_DESCRIPTION) };
}

export function parseMorePage(params: { readonly replyId: string; readonly prefix: string }): number | undefined {
  const expected = `${REPLY_ID.MORE_PREFIX}${params.prefix}:`;
  if (!params.replyId.startsWith(expected)) return undefined;
  const page = Number(params.replyId.slice(expected.length));
  return Number.isInteger(page) && page >= 0 ? page : undefined;
}
