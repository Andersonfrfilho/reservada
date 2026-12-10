// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, FLOW_KEY, LINK_BUTTON, NAV_OPTION, NODE } from './botFlows.constant';
import {
  actionNode, checkNode, choiceNode, conditionNode, ctaUrlNode, dateConfirmationNodes, dynamicChoiceNode, handoffNode, locationNodes, messageNode, pendingCheckOutNodes, questionNode, retryNode,
  type BotFlowGraph, type BotTexts, type ChoiceOption,
} from './flowNodes';
import { ANYTHING_ELSE, flowTarget } from './frontDeskFlows';
import { timeNodes } from './tableFlow';

const OPTION = {
  RESCHEDULE: ['reschedule', '📅 Trocar data'],
  COMPANIONS: ['companions', '👥 Acompanhantes'],
  CANCEL: ['cancel', '❌ Cancelar reserva'],
  ORDERS: ['orders', '🍽️ Pedir pratos'],
  DIRECTIONS: ['directions', '📍 Como chegar'],
  HUMAN: ['human', '🙋 Falar com a equipe'],
  NEW: ['new', '🆕 Nova reserva'],
  BACK: ['back', '🔙 Voltar'],
} as const satisfies Record<string, ChoiceOption>;

const OPTION_TARGET: Readonly<Record<string, string>> = {
  reschedule: 'reschedule_start', companions: 'companions_prepare', cancel: 'cancel_prepare', orders: 'order_prepare', directions: 'directions_check',
  human: NODE.HANDOFF, new: flowTarget(FLOW_KEY.MENU), back: 'back_route',
};

// Which options a reservation offers: the guest rules allow a new date for a stay and a table; the dishes only make sense in a stay; a table has no companions.
const OPTIONS_BY_KIND = {
  lodging: [OPTION.RESCHEDULE, OPTION.COMPANIONS, OPTION.CANCEL, OPTION.ORDERS, OPTION.DIRECTIONS, OPTION.HUMAN, OPTION.NEW, OPTION.BACK],
  restaurant: [OPTION.RESCHEDULE, OPTION.DIRECTIONS, OPTION.HUMAN, OPTION.NEW, OPTION.BACK],
  event: [OPTION.COMPANIONS, OPTION.CANCEL, OPTION.DIRECTIONS, OPTION.HUMAN, OPTION.NEW, OPTION.BACK],
} as const satisfies Record<string, readonly ChoiceOption[]>;

const variable = (key: string): string => `{{${key}}}`;

function optionsNode(params: { readonly id: string; readonly texts: BotTexts; readonly options: readonly ChoiceOption[] }) {
  return choiceNode({
    id: params.id, question: params.texts.my_reservation_options, listButtonLabel: 'Ver opções', options: params.options,
    byAnswer: Object.fromEntries(params.options.map(([id]) => [id, OPTION_TARGET[id] ?? NODE.HANDOFF])), fallback: params.texts.fallback,
  });
}

function rescheduleNodes(texts: BotTexts): BotFlowGraph['nodes'] {
  const askAgain = 'reschedule_by_kind';
  const tableTime = timeNodes({ prefix: 'rs_', texts, afterPassed: 'rs_check' });
  return {
    ...Object.fromEntries(tableTime.map((node) => [node.id, node])),
    reschedule_start: actionNode({ id: 'reschedule_start', kind: FLOW_ACTION.START_MY_RESCHEDULE, next: 'reschedule_allowed' }),
    reschedule_allowed: checkNode({ id: 'reschedule_allowed', whenPassed: 'reschedule_intro', whenFailed: 'reschedule_blocked' }),
    reschedule_blocked: messageNode({ id: 'reschedule_blocked', text: variable(CONTEXT_KEY.MY_RESCHEDULE_ERROR), next: 'route' }),
    reschedule_intro: messageNode({ id: 'reschedule_intro', text: variable('botText_my_reschedule_intro'), next: askAgain }),
    reschedule_by_kind: conditionNode({ id: askAgain, contextKey: CONTEXT_KEY.MY_RESERVATION_KIND, value: 'restaurant', whenTrue: 'rs_table_day', whenFalse: 'rs_checkin' }),
    rs_checkin: questionNode({
      id: 'rs_checkin', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_IN, question: texts.reservation_ask_checkin, validation: { minDate: 'today' }, next: 'rs_checkin_confirm',
    }),
    ...dateConfirmationNodes({ id: 'rs_checkin', role: 'checkIn', contextKey: CONTEXT_KEY.CHECK_IN, next: 'rs_checkin_pending' }),
    ...pendingCheckOutNodes({ id: 'rs_checkin', passedNext: 'rs_checkout_confirm', failedNext: 'rs_checkout' }),
    rs_checkout: questionNode({
      id: 'rs_checkout', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_OUT, question: texts.reservation_ask_checkout,
      validation: { minDate: 'today', afterContextKey: CONTEXT_KEY.CHECK_IN }, next: 'rs_checkout_confirm',
    }),
    ...dateConfirmationNodes({ id: 'rs_checkout', role: 'checkOut', contextKey: CONTEXT_KEY.CHECK_OUT, next: 'rs_check' }),
    rs_table_day: questionNode({
      id: 'rs_table_day', questionType: 'date', contextKey: CONTEXT_KEY.TABLE_DATE, question: texts.my_reschedule_ask_table_day, validation: { minDate: 'today' }, next: 'rs_table_day_confirm',
    }),
    ...dateConfirmationNodes({ id: 'rs_table_day', role: 'table', contextKey: CONTEXT_KEY.TABLE_DATE, next: 'rs_time' }),
    // Same checks the real change makes; a refused slot says why and asks again, and the third refusal calls the team.
    rs_check: actionNode({ id: 'rs_check', kind: FLOW_ACTION.CHECK_MY_RESCHEDULE_SLOT, next: 'rs_checked' }),
    rs_checked: checkNode({ id: 'rs_checked', whenPassed: 'rs_summary', whenFailed: 'rs_retry' }),
    rs_retry: retryNode({ id: 'rs_retry', retry: 'rs_error' }),
    rs_error: messageNode({ id: 'rs_error', text: variable(CONTEXT_KEY.MY_RESCHEDULE_ERROR), next: askAgain }),
    rs_summary: messageNode({ id: 'rs_summary', text: variable(CONTEXT_KEY.MY_RESCHEDULE_SUMMARY), next: 'rs_confirm' }),
    rs_confirm: choiceNode({
      id: 'rs_confirm', question: texts.my_reschedule_confirm_question, options: [NAV_OPTION.CONFIRM, NAV_OPTION.FIX, NAV_OPTION.CANCEL],
      byAnswer: { confirm: 'rs_apply', fix: askAgain, cancel: 'rs_cancelled' }, fallback: texts.fallback,
    }),
    rs_apply: {
      ...actionNode({ id: 'rs_apply', kind: FLOW_ACTION.APPLY_MY_RESCHEDULE, params: { whenFailed: 'rs_apply_failed', whenIncomplete: askAgain }, next: 'rs_done' }),
      possibleNext: ['rs_apply_failed', askAgain],
    },
    rs_apply_failed: messageNode({ id: 'rs_apply_failed', text: variable(CONTEXT_KEY.MY_RESCHEDULE_ERROR), next: 'route' }),
    rs_done: messageNode({ id: 'rs_done', text: variable('botText_my_reschedule_done'), next: 'rs_done_code' }),
    rs_done_code: messageNode({ id: 'rs_done_code', text: `\`\`\`${variable(CONTEXT_KEY.MY_RESERVATION_CODE)}\`\`\``, next: ANYTHING_ELSE }),
    rs_cancelled: messageNode({ id: 'rs_cancelled', text: texts.my_reschedule_cancelled, next: 'route' }),
  };
}

// "Minha reserva": the summary of the reservation of the number (a list to pick when there are several) and what can be done with it.
export function buildMyReservationFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.MY_RESERVATION, label: 'Minha reserva', startNodeId: 'start',
    nodes: {
      start: actionNode({ id: 'start', kind: FLOW_ACTION.CHECK_MY_RESERVATIONS, next: 'has' }),
      has: checkNode({ id: 'has', whenPassed: 'is_single', whenFailed: 'none' }),
      none: messageNode({ id: 'none', text: texts.my_reservation_none, next: flowTarget(FLOW_KEY.MENU) }),
      is_single: conditionNode({ id: 'is_single', contextKey: CONTEXT_KEY.MY_RESERVATION_SINGLE, value: 'true', whenTrue: 'load', whenFalse: 'pick' }),
      pick: dynamicChoiceNode({
        id: 'pick', provider: CHOICE_PROVIDER.MY_RESERVATIONS, contextKey: CONTEXT_KEY.MY_RESERVATION_CODE, question: texts.my_reservation_pick,
        listButtonLabel: 'Ver reservas', fallback: texts.fallback, next: 'load',
      }),
      load: actionNode({ id: 'load', kind: FLOW_ACTION.LOAD_MY_RESERVATION, next: 'loaded' }),
      loaded: checkNode({ id: 'loaded', whenPassed: 'summary', whenFailed: 'none' }),
      summary: messageNode({ id: 'summary', text: variable(CONTEXT_KEY.MY_RESERVATION_SUMMARY), next: 'summary_code' }),
      // The code goes alone, in monospace, so it is easy to copy.
      summary_code: messageNode({ id: 'summary_code', text: `\`\`\`${variable(CONTEXT_KEY.MY_RESERVATION_CODE)}\`\`\``, next: 'route' }),
      route: conditionNode({ id: 'route', contextKey: CONTEXT_KEY.MY_RESERVATION_KIND, value: 'lodging', whenTrue: 'options_lodging', whenFalse: 'route_table' }),
      route_table: conditionNode({ id: 'route_table', contextKey: CONTEXT_KEY.MY_RESERVATION_KIND, value: 'restaurant', whenTrue: 'options_restaurant', whenFalse: 'options_event' }),
      options_lodging: optionsNode({ id: 'options_lodging', texts, options: OPTIONS_BY_KIND.lodging }),
      options_restaurant: optionsNode({ id: 'options_restaurant', texts, options: OPTIONS_BY_KIND.restaurant }),
      options_event: optionsNode({ id: 'options_event', texts, options: OPTIONS_BY_KIND.event }),
      back_route: conditionNode({ id: 'back_route', contextKey: CONTEXT_KEY.MY_RESERVATION_SINGLE, value: 'true', whenTrue: flowTarget(FLOW_KEY.MENU_GUEST), whenFalse: 'pick' }),
      ...rescheduleNodes(texts),
      companions_prepare: actionNode({ id: 'companions_prepare', kind: FLOW_ACTION.PREPARE_MY_COMPANIONS_LINK, next: 'companions_ok' }),
      companions_ok: checkNode({ id: 'companions_ok', whenPassed: 'companions_link', whenFailed: 'none' }),
      companions_link: ctaUrlNode({
        id: 'companions_link', body: texts.my_reservation_companions, displayText: LINK_BUTTON.MY_ACCOUNT, url: variable(CONTEXT_KEY.MY_RESERVATION_ACCOUNT_URL), next: ANYTHING_ELSE,
      }),
      // Cancelling a reservation with money on it is never done in the chat: the link takes the guest to the signed-in guest area, where the account proves who is asking.
      cancel_prepare: actionNode({ id: 'cancel_prepare', kind: FLOW_ACTION.PREPARE_MY_COMPANIONS_LINK, next: 'cancel_ok' }),
      cancel_ok: checkNode({ id: 'cancel_ok', whenPassed: 'cancel_link', whenFailed: 'none' }),
      cancel_link: ctaUrlNode({
        id: 'cancel_link', body: texts.my_reservation_cancel, displayText: LINK_BUTTON.MY_ACCOUNT, url: variable(CONTEXT_KEY.MY_RESERVATION_ACCOUNT_URL), next: ANYTHING_ELSE,
      }),
      // The restaurant order flow, with the days of the stay, the name and the people already filled in.
      order_prepare: actionNode({ id: 'order_prepare', kind: FLOW_ACTION.PREPARE_STAY_ORDER, next: 'order_ok' }),
      order_ok: checkNode({ id: 'order_ok', whenPassed: flowTarget(FLOW_KEY.ORDER), whenFailed: 'none' }),
      directions_check: conditionNode({ id: 'directions_check', contextKey: CONTEXT_KEY.MY_RESERVATION_IS_CONFIRMED, value: 'true', whenTrue: 'directions_text', whenFalse: 'directions_pending' }),
      directions_text: messageNode({ id: 'directions_text', text: texts.my_reservation_directions, next: 'directions_place' }),
      ...locationNodes({ id: 'directions_place', next: ANYTHING_ELSE }),
      directions_pending: messageNode({ id: 'directions_pending', text: texts.my_reservation_directions_pending, next: 'route' }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}
