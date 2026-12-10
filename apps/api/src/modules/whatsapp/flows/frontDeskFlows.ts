// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';

import type { BotFaqEntry, BotMenuOption } from '@/modules/bot/shared/bot.types';
import { normalizeText } from '@/shared/text/normalizeText';
import { MENU_OPTION_ACTION, WHATSAPP_CHOICE_LIMIT, type MenuOptionAction } from '@/modules/bot/shared/menuActions.constant';

import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, FLOW_KEY, LINK_BUTTON, NAV_OPTION, NO_KEYWORDS, NODE, YES_KEYWORDS } from './botFlows.constant';
import {
  actionNode, checkNode, choiceNode, conditionNode, ctaUrlNode, dynamicChoiceNode, handoffNode, locationNodes, messageNode, setContextNode, type BotFlowGraph, type BotTexts, type ChoiceOption,
} from './flowNodes';

const LOCATION_QUESTION = /onde fica|endereco|localizacao|como chegar|mapa/;

// A FAQ entry about where the place is also gets the native location.
export function isLocationFaq(entry: Pick<BotFaqEntry, 'question' | 'keywords'>): boolean {
  return LOCATION_QUESTION.test(normalizeText([entry.question, ...entry.keywords].join(' ')));
}

const flowTarget = (key: string): string => `flow:${key}`;
const ANYTHING_ELSE = flowTarget(FLOW_KEY.ANYTHING_ELSE);
// Where every "back to the menu" goes: it picks the menu that has "Minha reserva" for a number with a reservation in progress.
const MENU_ENTRY = flowTarget(FLOW_KEY.MENU_ENTRY);

const TARGET_BY_ACTION: Partial<Record<MenuOptionAction, string>> = {
  [MENU_OPTION_ACTION.LODGING_PACKAGES]: flowTarget(FLOW_KEY.LODGING),
  [MENU_OPTION_ACTION.EVENT_PACKAGES]: flowTarget(FLOW_KEY.EVENTS),
  [MENU_OPTION_ACTION.RESTAURANT_MENU]: flowTarget(FLOW_KEY.RESTAURANT),
  [MENU_OPTION_ACTION.ADVANCE_ORDER]: flowTarget(FLOW_KEY.ORDER),
  [MENU_OPTION_ACTION.RESERVATION_REQUEST]: flowTarget(FLOW_KEY.RESERVATION),
  [MENU_OPTION_ACTION.FAQ]: flowTarget(FLOW_KEY.FAQ),
  [MENU_OPTION_ACTION.HUMAN]: flowTarget(FLOW_KEY.HUMAN_REQUEST),
};

// FAQ answers reached by keyword; `syncFaqRoutes` rewrites exactly these nodes and routes.
export function buildFaqEntries(faq: readonly BotFaqEntry[]): { nodes: Record<string, FlowNodeData>; routes: Record<string, string> } {
  const nodes: Record<string, FlowNodeData> = {};
  const routes: Record<string, string> = {};
  faq.forEach((entry, index) => {
    const nodeId = `${NODE.FAQ_ENTRY_PREFIX}${index}`;
    if (isLocationFaq(entry)) {
      Object.assign(nodes, { [nodeId]: messageNode({ id: nodeId, text: entry.answer, next: `${nodeId}_place` }), ...locationNodes({ id: `${nodeId}_place`, next: ANYTHING_ELSE }) });
    } else {
      nodes[nodeId] = messageNode({ id: nodeId, text: entry.answer, next: ANYTHING_ELSE });
    }
    for (const keyword of entry.keywords) routes[keyword] = nodeId;
  });
  return { nodes, routes };
}

export function buildMainFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.MAIN, label: 'Boas-vindas', startNodeId: 'welcome_sticker',
    nodes: {
      welcome_sticker: actionNode({ id: 'welcome_sticker', kind: FLOW_ACTION.SEND_WELCOME_STICKER, next: 'check_welcomed' }),
      check_welcomed: {
        id: 'check_welcomed', type: 'condition', conditionContextKey: CONTEXT_KEY.WELCOMED, conditionOperator: '==', conditionValue: 'true',
        next: { byAnswer: { true: 'welcome_back', false: 'welcome' }, default: 'welcome' },
      },
      welcome: { ...setContextNode({ id: 'welcome', values: { [CONTEXT_KEY.WELCOMED]: true }, next: MENU_ENTRY }), directMessage: texts.welcome },
      welcome_back: messageNode({ id: 'welcome_back', text: texts.welcome_back, next: MENU_ENTRY }),
    },
  };
}

// The menu for a number with a reservation in progress: the same options with "Minha reserva" first (a list holds ten rows).
export function buildMenuFlow(params: {
  readonly texts: BotTexts;
  readonly options: readonly BotMenuOption[];
  readonly faq: readonly BotFaqEntry[];
  readonly hasReservation?: boolean;
}): BotFlowGraph {
  const { texts } = params;
  const hasReservation = params.hasReservation === true;
  // A list holds ten rows: the language row always closes the menu, and "Minha reserva" opens it when there is one.
  const menuOptions = params.options.slice(0, WHATSAPP_CHOICE_LIMIT.LIST_ROWS - (hasReservation ? 2 : 1));
  const faqEntries = buildFaqEntries(params.faq);
  const nodes: Record<string, FlowNodeData> = { ...faqEntries.nodes, [NODE.HANDOFF]: handoffNode(texts) };
  const options: ChoiceOption[] = hasReservation ? [NAV_OPTION.MY_RESERVATION] : [];
  const byAnswer: Record<string, string> = hasReservation ? { [NAV_OPTION.MY_RESERVATION[0]]: flowTarget(FLOW_KEY.MY_RESERVATION) } : {};
  const descriptions: Record<string, string> = {};
  menuOptions.forEach((option, index) => {
    const optionId = options.some(([id]) => id === option.action) ? `${option.action}_${index}` : option.action;
    options.push([optionId, option.title]);
    if (option.description) descriptions[optionId] = option.description;
    if (option.action === MENU_OPTION_ACTION.TEXT_REPLY) {
      const replyNodeId = `reply_${index}`;
      nodes[replyNodeId] = messageNode({ id: replyNodeId, text: option.replyText, next: ANYTHING_ELSE });
      byAnswer[optionId] = replyNodeId;
      return;
    }
    if (option.action === MENU_OPTION_ACTION.SITE_LINK) {
      const linkNodeId = `${NODE.SITE_LINK_PREFIX}${index}`;
      Object.assign(nodes, {
        [linkNodeId]: ctaUrlNode({ id: linkNodeId, body: texts.menu_site_link, displayText: LINK_BUTTON.SITE, url: '{{catalogUrl}}', next: `${linkNodeId}_place` }),
        ...locationNodes({ id: `${linkNodeId}_place`, next: ANYTHING_ELSE }),
      });
      byAnswer[optionId] = linkNodeId;
      return;
    }
    byAnswer[optionId] = TARGET_BY_ACTION[option.action] ?? NODE.HANDOFF;
  });
  options.push(NAV_OPTION.LANGUAGE);
  byAnswer[NAV_OPTION.LANGUAGE[0]] = flowTarget(FLOW_KEY.LANGUAGE);
  nodes['menu'] = choiceNode({
    id: 'menu', question: texts.menu_prompt, listButtonLabel: texts.menu_button, options, descriptions, byAnswer,
    byKeyword: faqEntries.routes, fallback: texts.fallback,
  });
  return hasReservation
    ? { key: FLOW_KEY.MENU_GUEST, label: 'Menu principal (com reserva)', startNodeId: 'menu', nodes }
    : { key: FLOW_KEY.MENU, label: 'Menu principal', startNodeId: 'menu', nodes };
}

// Picks the menu: a number with one reservation in progress hears about it first; with none, the plain menu.
export function buildMenuEntryFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.MENU_ENTRY, label: 'Entrada do menu', startNodeId: 'detect',
    nodes: {
      detect: actionNode({ id: 'detect', kind: FLOW_ACTION.CHECK_MY_RESERVATIONS, next: 'has_reservation' }),
      has_reservation: checkNode({ id: 'has_reservation', whenPassed: 'is_single', whenFailed: flowTarget(FLOW_KEY.MENU) }),
      is_single: conditionNode({ id: 'is_single', contextKey: CONTEXT_KEY.MY_RESERVATION_SINGLE, value: 'true', whenTrue: 'mention', whenFalse: flowTarget(FLOW_KEY.MENU_GUEST) }),
      mention: messageNode({ id: 'mention', text: texts.menu_my_reservation_one, next: flowTarget(FLOW_KEY.MENU_GUEST) }),
    },
  };
}

export function buildAnythingElseFlow(params: { readonly texts: BotTexts; readonly faq: readonly BotFaqEntry[] }): BotFlowGraph {
  const { texts } = params;
  const faqEntries = buildFaqEntries(params.faq);
  return {
    key: FLOW_KEY.ANYTHING_ELSE, label: 'Posso ajudar em mais algo?', startNodeId: 'anything_else',
    nodes: {
      ...faqEntries.nodes,
      [NODE.HANDOFF]: handoffNode(texts),
      // Ends the flow: the next message starts again from the welcome-back.
      goodbye: messageNode({ id: 'goodbye', text: texts.goodbye }),
      anything_else: choiceNode({
        id: 'anything_else', question: texts.anything_else, options: [NAV_OPTION.MENU, NAV_OPTION.HUMAN, NAV_OPTION.THANKS],
        byAnswer: { menu: MENU_ENTRY, human: flowTarget(FLOW_KEY.HUMAN_REQUEST), thanks: 'goodbye' },
        byKeyword: { ...Object.fromEntries(NO_KEYWORDS.map((keyword) => [keyword, 'goodbye'])), ...faqEntries.routes }, fallback: texts.fallback,
      }),
    },
  };
}

// Every request for a person goes through here: a hosted guest asking out of hours first gets the on-call contact (and the team an urgent alert), then the handoff.
export function buildHumanRequestFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.HUMAN_REQUEST, label: 'Pedido de atendente', startNodeId: 'check_on_call',
    nodes: {
      check_on_call: actionNode({ id: 'check_on_call', kind: FLOW_ACTION.CHECK_ON_CALL, next: 'has_on_call' }),
      has_on_call: checkNode({ id: 'has_on_call', whenPassed: 'on_call_link', whenFailed: NODE.HANDOFF }),
      on_call_link: ctaUrlNode({ id: 'on_call_link', body: texts.on_call_contact, displayText: LINK_BUTTON.ON_CALL, url: `{{${CONTEXT_KEY.ON_CALL_URL}}}`, next: NODE.HANDOFF }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}

export function buildReleasedFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.RELEASED, label: 'Devolvida pela equipe', startNodeId: 'released',
    nodes: { released: messageNode({ id: 'released', text: texts.released_by_staff, next: MENU_ENTRY }) },
  };
}

export function buildFaqFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.FAQ, label: 'Dúvidas frequentes', startNodeId: 'check',
    nodes: {
      check: actionNode({ id: 'check', kind: FLOW_ACTION.CHECK_OPTIONS, params: { provider: CHOICE_PROVIDER.FAQ_QUESTIONS }, next: 'has_options' }),
      has_options: checkNode({ id: 'has_options', whenPassed: 'list', whenFailed: 'empty' }),
      list: dynamicChoiceNode({
        id: 'list', provider: CHOICE_PROVIDER.FAQ_QUESTIONS, contextKey: CONTEXT_KEY.FAQ_ID, question: texts.faq_intro,
        listButtonLabel: 'Ver dúvidas', fallback: texts.fallback, next: 'load',
      }),
      load: actionNode({ id: 'load', kind: FLOW_ACTION.LOAD_FAQ_ANSWER, next: 'answer' }),
      answer: messageNode({ id: 'answer', text: `{{${CONTEXT_KEY.FAQ_ANSWER}}}`, next: 'answer_place_check' }),
      answer_place_check: conditionNode({ id: 'answer_place_check', contextKey: CONTEXT_KEY.FAQ_IS_LOCATION, value: 'true', whenTrue: 'answer_place', whenFalse: ANYTHING_ELSE }),
      ...locationNodes({ id: 'answer_place', next: ANYTHING_ELSE }),
      empty: emptyChoiceNode({ texts, question: texts.faq_empty }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}

// "Nothing to show here": offer the team or the menu.
export function emptyChoiceNode(params: { readonly texts: BotTexts; readonly question: string; readonly id?: string; readonly answersNo?: string }): FlowNodeData {
  return choiceNode({
    id: params.id ?? 'empty', question: params.question, options: [NAV_OPTION.HUMAN, NAV_OPTION.MENU],
    byAnswer: { human: NODE.HANDOFF, menu: MENU_ENTRY }, fallback: params.texts.fallback,
    // "Sim" asks for the team; "Não" ends politely instead of "não entendi".
    byKeyword: params.answersNo ? { ...Object.fromEntries(NO_KEYWORDS.map((keyword) => [keyword, params.answersNo as string])), ...Object.fromEntries(YES_KEYWORDS.map((keyword) => [keyword, NODE.HANDOFF])) } : {},
  });
}

export { ANYTHING_ELSE, flowTarget };
