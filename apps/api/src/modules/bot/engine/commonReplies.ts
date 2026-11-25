// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { fillPlaceholders, type BotTextKey } from '../shared/botTexts.constant';
import { FALLBACK_LIMIT_BEFORE_HANDOFF } from '../shared/menuActions.constant';
import { describeBusinessHours, isWithinBusinessHours } from './businessHours';
import { CONVERSATION_MODE, type BotContext, type ConversationData, type OutgoingMessage, type StepResult } from './engine.types';
import { COMMON_OPTION, REPLY_ID, buttonsMessage, choiceMessage, textMessage } from './messageBuilders';

export const STATE = {
  START: 'start',
  MENU: 'menu',
  HANDOFF: 'handoff',
} as const;

const DEFAULT_CONTACT_NAME = 'tudo bem';

export function say(params: { readonly context: BotContext; readonly key: BotTextKey; readonly values?: Record<string, string> }): string {
  return fillPlaceholders({
    template: params.context.texts[params.key],
    values: {
      nome: firstName(params.context.contactName),
      estabelecimento: params.context.tenantName,
      ...params.values,
    },
  });
}

function firstName(name: string | undefined): string {
  const first = name?.trim().split(/\s+/)[0];
  return first && first.length > 0 ? first : DEFAULT_CONTACT_NAME;
}

export function menuMessage(context: BotContext): OutgoingMessage {
  return choiceMessage({
    body: say({ context, key: 'menu_prompt' }),
    buttonText: say({ context, key: 'menu_button' }),
    options: context.menuOptions.map((option) => ({
      id: `${REPLY_ID.MENU_OPTION_PREFIX}${option.id}`,
      title: option.title,
      description: option.description,
    })),
  });
}

export function showMenu(params: { readonly context: BotContext; readonly greeting?: OutgoingMessage }): StepResult {
  const replies = params.greeting ? [params.greeting, menuMessage(params.context)] : [menuMessage(params.context)];
  return { replies, state: STATE.MENU, data: {}, mode: CONVERSATION_MODE.BOT };
}

export function anythingElseMessage(context: BotContext): OutgoingMessage {
  return buttonsMessage({ body: say({ context, key: 'anything_else' }), options: [COMMON_OPTION.MENU, COMMON_OPTION.HUMAN] });
}

export function requestHandoff(params: { readonly context: BotContext; readonly data: ConversationData; readonly reason: string }): StepResult {
  const { context } = params;
  const isOpen = isWithinBusinessHours({ now: context.now, timezone: context.timezone, entries: context.businessHours });
  const body = isOpen
    ? say({ context, key: 'human_in_hours' })
    : say({ context, key: 'human_out_of_hours', values: { horario: describeBusinessHours(context.businessHours) } });
  return {
    replies: [textMessage(body)],
    state: STATE.HANDOFF,
    data: params.data,
    mode: CONVERSATION_MODE.WAITING_HUMAN,
    handoffReason: isOpen ? params.reason : `${params.reason}:out_of_hours`,
  };
}

export function fallback(params: { readonly context: BotContext; readonly data: ConversationData }): StepResult {
  const fallbackCount = Number(params.data['fallbackCount'] ?? 0) + 1;
  if (fallbackCount >= FALLBACK_LIMIT_BEFORE_HANDOFF + 1) {
    return requestHandoff({ context: params.context, data: { ...params.data, fallbackCount: 0 }, reason: 'not_understood' });
  }
  return {
    replies: [textMessage(say({ context: params.context, key: 'fallback' })), menuMessage(params.context)],
    state: STATE.MENU,
    data: { ...params.data, fallbackCount },
  };
}

export function invalidAnswer(params: {
  readonly context: BotContext;
  readonly state: string;
  readonly data: ConversationData;
  readonly key: BotTextKey;
  readonly reask: OutgoingMessage;
}): StepResult {
  const invalidCount = Number(params.data['invalidCount'] ?? 0) + 1;
  if (invalidCount > FALLBACK_LIMIT_BEFORE_HANDOFF) {
    return requestHandoff({ context: params.context, data: { ...params.data, invalidCount: 0 }, reason: 'invalid_answers' });
  }
  return {
    replies: [textMessage(say({ context: params.context, key: params.key })), params.reask],
    state: params.state,
    data: { ...params.data, invalidCount },
  };
}

export function withoutCounters(data: ConversationData): ConversationData {
  const { invalidCount: _invalidCount, fallbackCount: _fallbackCount, ...rest } = data;
  return rest;
}
