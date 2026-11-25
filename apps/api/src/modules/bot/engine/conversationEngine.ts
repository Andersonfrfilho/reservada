// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { normalizeText } from '@/shared/text/normalizeText';

import { MENU_OPTION_ACTION } from '../shared/menuActions.constant';
import { STATE, anythingElseMessage, fallback, requestHandoff, say, showMenu } from './commonReplies';
import { CONVERSATION_MODE, type BotMenuOption, type ConversationMode, type StepParams, type StepResult } from './engine.types';
import { findFaqAnswer } from './faqMatcher';
import { FAQ_STATE, answerFaq, answerFaqById, handleFaq, startFaq } from './faqFlow';
import { COMMON_OPTION, REPLY_ID, buttonsMessage, textMessage } from './messageBuilders';
import { handleOrder, startOrder } from './orderFlow';
import { PACKAGES_STATE, handlePackages, startPackages } from './packagesFlow';
import { handleReservation, startReservation } from './reservationFlow';
import { RESTAURANT_STATE, handleRestaurant, startRestaurant } from './restaurantFlow';

const MENU_WORDS = new Set(['menu', 'inicio', 'voltar', 'comecar', 'recomecar', 'opcoes', 'cardapio de opcoes']);
const HUMAN_PATTERN = /\b(atendente|humano|humana|pessoa de verdade|falar com alguem|falar com a equipe)\b/;
const GREETING_PATTERN = /^(oi+|ola|opa|eae|e ai|bom dia|boa tarde|boa noite|hello|hi)\b/;

type Command = 'menu' | 'human' | undefined;

export type RunStepParams = StepParams & { readonly mode: ConversationMode };

function detectCommand(params: StepParams): Command {
  const { input } = params;
  if (input.kind === 'reply') {
    if (input.replyId === REPLY_ID.MENU) return 'menu';
    if (input.replyId === REPLY_ID.HUMAN) return 'human';
    return undefined;
  }
  if (input.kind !== 'text') return undefined;
  const text = normalizeText(input.text);
  if (MENU_WORDS.has(text)) return 'menu';
  if (HUMAN_PATTERN.test(text)) return 'human';
  return undefined;
}

export async function runConversationStep(params: RunStepParams): Promise<StepResult | undefined> {
  if (params.mode === CONVERSATION_MODE.HUMAN) return undefined;
  const command = detectCommand(params);
  if (params.mode === CONVERSATION_MODE.WAITING_HUMAN) {
    return command === 'menu' ? showMenu({ context: params.context }) : undefined;
  }
  if (command === 'human') return requestHandoff({ context: params.context, data: params.data, reason: 'requested' });
  if (command === 'menu') return showMenu({ context: params.context });
  if (params.input.kind === 'unsupported') return unsupported(params);
  if (params.state === STATE.START) return greetAndShowMenu(params);
  const shortcut = await routeGlobalReply(params);
  if (shortcut) return shortcut;
  return routeByState(params);
}

function greetAndShowMenu(params: StepParams): StepResult {
  const key = params.context.isFirstContact ? 'welcome' : 'welcome_back';
  return showMenu({ context: params.context, greeting: textMessage(say({ context: params.context, key })) });
}

function unsupported(params: StepParams): StepResult {
  return {
    replies: [buttonsMessage({ body: say({ context: params.context, key: 'unsupported_message' }), options: [COMMON_OPTION.MENU, COMMON_OPTION.HUMAN] })],
    state: params.state,
    data: params.data,
  };
}

async function routeGlobalReply(params: StepParams): Promise<StepResult | undefined> {
  const { input, context, data } = params;
  if (input.kind !== 'reply') return undefined;
  const { replyId } = input;
  if (replyId.startsWith(REPLY_ID.MENU_OPTION_PREFIX)) {
    const option = context.menuOptions.find((candidate) => `${REPLY_ID.MENU_OPTION_PREFIX}${candidate.id}` === replyId);
    return option ? runMenuOption({ params, option }) : showMenu({ context });
  }
  if (replyId === REPLY_ID.FAQ_LIST) return startFaq({ context });
  if (replyId === REPLY_ID.ORDER_START) return startOrder({ context, data });
  if (replyId === REPLY_ID.RESTAURANT_MENU) return startRestaurant(context);
  if (replyId.startsWith(REPLY_ID.FAQ_PREFIX) && params.state !== FAQ_STATE) return answerFaqById({ context, data, replyId });
  return undefined;
}

async function routeByState(params: StepParams): Promise<StepResult> {
  const { state } = params;
  if (state.startsWith('reservation.')) return handleReservation(params);
  if (state.startsWith('order.')) return handleOrder(params);
  if (params.input.kind === 'text') return handleMenuText(params);
  if (state === PACKAGES_STATE) return handlePackages(params);
  if (state === RESTAURANT_STATE) return handleRestaurant(params);
  if (state === FAQ_STATE) return handleFaq(params);
  return handleMenuText(params);
}

async function handleMenuText(params: StepParams): Promise<StepResult> {
  const { input, context, data } = params;
  if (input.kind !== 'text') return fallback({ context, data });
  const text = normalizeText(input.text);
  const option = context.menuOptions.find((candidate) => normalizeText(candidate.title) === text);
  if (option) return runMenuOption({ params, option });
  if (GREETING_PATTERN.test(text) && text.split(' ').length <= 4) return greetAndShowMenu(params);
  const entry = findFaqAnswer({ text: input.text, entries: await context.ports.listFaq() });
  if (entry) return answerFaq({ context, entry });
  return fallback({ context, data });
}

async function runMenuOption(args: { readonly params: StepParams; readonly option: BotMenuOption }): Promise<StepResult> {
  const { params, option } = args;
  const { context, data } = params;
  switch (option.action) {
    case MENU_OPTION_ACTION.LODGING_PACKAGES: return startPackages({ context, category: 'lodging' });
    case MENU_OPTION_ACTION.EVENT_PACKAGES: return startPackages({ context, category: 'event' });
    case MENU_OPTION_ACTION.RESTAURANT_MENU: return startRestaurant(context);
    case MENU_OPTION_ACTION.ADVANCE_ORDER: return startOrder({ context, data });
    case MENU_OPTION_ACTION.RESERVATION_REQUEST: return startReservation({ context, data });
    case MENU_OPTION_ACTION.FAQ: return startFaq({ context });
    case MENU_OPTION_ACTION.HUMAN: return requestHandoff({ context, data, reason: 'requested' });
    case MENU_OPTION_ACTION.TEXT_REPLY:
      return { replies: [textMessage(option.replyText || option.title), anythingElseMessage(context)], state: STATE.MENU, data: {} };
  }
}
