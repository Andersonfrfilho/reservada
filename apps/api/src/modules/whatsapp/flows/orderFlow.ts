// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, FLOW_KEY, NAV_OPTION, NODE } from './botFlows.constant';
import {
  actionNode, checkNode, choiceNode, conditionNode, dateConfirmationNodes, dynamicChoiceNode, handoffNode, locationNodes, messageNode, questionNode, retryNode, setContextNode, textLengthGuardNodes, type BotFlowGraph, type BotTexts,
} from './flowNodes';
import { MAXIMUM_NOTES_LENGTH } from './actionInputs';
import { ANYTHING_ELSE } from './frontDeskFlows';
import { emailQuestionNodes } from './emailNodes';
import { peopleQuestionNodes } from './peopleNodes';

const QUANTITY_OPTIONS = [['1', '🍽️ 1'], ['2', '🍽️ 2'], ['3', '🍽️ 3']] as const;
const summaryText = (intro: string): string => [intro, '', `{{${CONTEXT_KEY.ORDER_RECEIPT}}}`].join('\n');

// A order started from "Minha reserva" (stay mode) picks the day among the days of the stay and already knows the name and the people.
const isStay = (id: string, whenStay: string, whenOther: string) =>
  conditionNode({ id, contextKey: CONTEXT_KEY.ORDER_STAY_ACTIVE, value: 'true', whenTrue: whenStay, whenFalse: whenOther });

export function buildOrderFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.ORDER, label: 'Pedido antecipado', startNodeId: 'start',
    nodes: {
      start: actionNode({ id: 'start', kind: FLOW_ACTION.START_ORDER, message: texts.order_intro, next: 'start_gate' }),
      start_gate: isStay('start_gate', 'stay_day', 'date'),
      stay_day: dynamicChoiceNode({
        id: 'stay_day', provider: CHOICE_PROVIDER.STAY_ORDER_DAYS, contextKey: CONTEXT_KEY.ORDER_DATE, question: texts.my_reservation_order_day,
        listButtonLabel: 'Escolher', fallback: texts.fallback, next: 'date_confirm',
      }),
      date: questionNode({
        id: 'date', questionType: 'date', contextKey: CONTEXT_KEY.ORDER_DATE, question: texts.order_ask_date,
        validation: { minDate: 'today' }, next: 'date_confirm',
      }),
      ...dateConfirmationNodes({ id: 'date', role: 'order', contextKey: CONTEXT_KEY.ORDER_DATE, next: 'check_day' }),
      check_day: actionNode({
        id: 'check_day', kind: FLOW_ACTION.CHECK_OPTIONS, params: { provider: CHOICE_PROVIDER.ORDER_CATEGORIES }, next: 'day_ok',
      }),
      day_ok: checkNode({ id: 'day_ok', whenPassed: 'time', whenFailed: 'no_items' }),
      no_items: messageNode({ id: 'no_items', text: texts.order_no_items_day, next: 'no_items_next' }),
      no_items_next: isStay('no_items_next', 'stay_day', 'date'),
      time: questionNode({
        id: 'time', questionType: 'text', contextKey: CONTEXT_KEY.ORDER_TIME, question: texts.order_ask_time, fallback: texts.invalid_time,
        validation: { maxLength: 20 }, hasHandoffKeywords: true, next: 'time_normalize',
      }),
      time_normalize: actionNode({ id: 'time_normalize', kind: FLOW_ACTION.NORMALIZE_ORDER_TIME, next: 'people_gate' }),
      people_gate: isStay('people_gate', 'category', 'people'),
      ...peopleQuestionNodes({
        id: 'people', texts, contextKey: CONTEXT_KEY.PEOPLE, category: 'order', question: texts.order_ask_people, next: 'category',
      }),
      category: dynamicChoiceNode({
        id: 'category', provider: CHOICE_PROVIDER.ORDER_CATEGORIES, contextKey: CONTEXT_KEY.ORDER_CATEGORY, question: texts.order_pick_item,
        listButtonLabel: 'Ver categorias', fallback: texts.fallback, next: 'item',
      }),
      item: dynamicChoiceNode({
        id: 'item', provider: CHOICE_PROVIDER.ORDER_ITEMS, contextKey: CONTEXT_KEY.ORDER_ITEM_ID, question: texts.order_pick_item,
        listButtonLabel: 'Ver pratos', fallback: texts.fallback, next: 'prepare_quantity',
      }),
      prepare_quantity: actionNode({ id: 'prepare_quantity', kind: FLOW_ACTION.PREPARE_QUANTITY, params: { whenMissing: 'item' }, next: 'quantity' }),
      quantity: choiceNode({
        id: 'quantity', question: texts.order_ask_quantity, options: QUANTITY_OPTIONS, contextKey: CONTEXT_KEY.ORDER_QUANTITY,
        acceptsFreeText: true, byAnswer: Object.fromEntries(QUANTITY_OPTIONS.map(([id]) => [id, 'add'])), defaultNext: 'add', fallback: texts.invalid_number,
      }),
      add: actionNode({ id: 'add', kind: FLOW_ACTION.ADD_ORDER_ITEM, next: 'quantity_ok' }),
      quantity_ok: checkNode({ id: 'quantity_ok', whenPassed: 'more', whenFailed: 'quantity_retry' }),
      quantity_retry: retryNode({ id: 'quantity_retry', retry: 'invalid_quantity' }),
      invalid_quantity: messageNode({ id: 'invalid_quantity', text: texts.invalid_number, next: 'quantity' }),
      more: choiceNode({
        id: 'more', question: texts.order_more, options: [['add', '➕ Adicionar prato'], ['finish', '✅ Finalizar pedido'], NAV_OPTION.CANCEL],
        byAnswer: { add: 'category', finish: 'notes', cancel: 'cancelled' }, fallback: texts.fallback,
      }),
      notes: choiceNode({
        id: 'notes', question: texts.order_ask_notes, options: [NAV_OPTION.SKIP], contextKey: CONTEXT_KEY.NOTES, acceptsFreeText: true,
        byAnswer: { skip: 'skip_notes' }, defaultNext: 'notes_length', fallback: texts.fallback,
      }),
      ...textLengthGuardNodes({
        id: 'notes_length', contextKey: CONTEXT_KEY.NOTES, maximum: MAXIMUM_NOTES_LENGTH, text: texts.text_too_long, whenPassed: 'resolve_name', askAgain: 'notes',
      }),
      skip_notes: setContextNode({ id: 'skip_notes', values: { [CONTEXT_KEY.NOTES]: null }, next: 'resolve_name' }),
      resolve_name: actionNode({ id: 'resolve_name', kind: FLOW_ACTION.RESOLVE_ORDER_NAME, next: 'name_known' }),
      name_known: checkNode({ id: 'name_known', whenPassed: 'email', whenFailed: 'name' }),
      name: questionNode({
        id: 'name', questionType: 'text', contextKey: CONTEXT_KEY.ORDER_CUSTOMER_NAME, question: texts.reservation_ask_name,
        validation: { minLength: 2, maxLength: 120 }, next: 'email',
      }),
      ...emailQuestionNodes({ id: 'email', texts, next: 'build_summary' }),
      build_summary: actionNode({ id: 'build_summary', kind: FLOW_ACTION.BUILD_ORDER_SUMMARY, next: 'summary_text' }),
      summary_text: messageNode({ id: 'summary_text', text: summaryText(texts.summary_intro_order), next: 'summary_place' }),
      ...locationNodes({ id: 'summary_place', next: 'summary' }),
      summary: choiceNode({
        id: 'summary', question: texts.summary_buttons_question, options: [NAV_OPTION.CONFIRM, NAV_OPTION.FIX, NAV_OPTION.CANCEL],
        byAnswer: { confirm: 'create', fix: 'fix', cancel: 'cancelled' }, fallback: texts.fallback,
      }),
      fix: choiceNode({
        id: 'fix', question: texts.summary_fix_question,
        options: [['datetime', '📅 Dia e hora'], ['people', '👥 Pessoas'], ['items', '🍽️ Pratos'], ['name', '🙋 Nome'], NAV_OPTION.EMAIL, NAV_OPTION.BACK_TO_SUMMARY],
        byAnswer: { datetime: 'fix_date_gate', people: 'fix_people', items: 'fix_items', name: 'fix_name', email: 'fix_email_ask', back: 'build_summary' }, fallback: texts.fallback,
      }),
      // A new day or time changes which dishes are served, so the dishes are picked again.
      fix_date_gate: isStay('fix_date_gate', 'fix_stay_day', 'fix_date'),
      fix_stay_day: dynamicChoiceNode({
        id: 'fix_stay_day', provider: CHOICE_PROVIDER.STAY_ORDER_DAYS, contextKey: CONTEXT_KEY.ORDER_DATE, question: texts.my_reservation_order_day,
        listButtonLabel: 'Escolher', fallback: texts.fallback, next: 'fix_date_confirm',
      }),
      fix_date: questionNode({
        id: 'fix_date', questionType: 'date', contextKey: CONTEXT_KEY.ORDER_DATE, question: texts.order_ask_date,
        validation: { minDate: 'today' }, next: 'fix_date_confirm',
      }),
      ...dateConfirmationNodes({ id: 'fix_date', role: 'order', contextKey: CONTEXT_KEY.ORDER_DATE, next: 'fix_check_day' }),
      fix_check_day: actionNode({ id: 'fix_check_day', kind: FLOW_ACTION.CHECK_OPTIONS, params: { provider: CHOICE_PROVIDER.ORDER_CATEGORIES }, next: 'fix_day_ok' }),
      fix_day_ok: checkNode({ id: 'fix_day_ok', whenPassed: 'fix_time', whenFailed: 'fix_no_items' }),
      fix_no_items: messageNode({ id: 'fix_no_items', text: texts.order_no_items_day, next: 'fix_no_items_next' }),
      fix_no_items_next: isStay('fix_no_items_next', 'fix_stay_day', 'fix_date'),
      fix_time: questionNode({
        id: 'fix_time', questionType: 'text', contextKey: CONTEXT_KEY.ORDER_TIME, question: texts.order_ask_time, fallback: texts.invalid_time,
        validation: { maxLength: 20 }, hasHandoffKeywords: true, next: 'fix_time_normalize',
      }),
      fix_time_normalize: actionNode({ id: 'fix_time_normalize', kind: FLOW_ACTION.NORMALIZE_ORDER_TIME, next: 'fix_items' }),
      ...peopleQuestionNodes({ id: 'fix_people', texts, contextKey: CONTEXT_KEY.PEOPLE, category: 'order', question: texts.order_ask_people, next: 'build_summary' }),
      ...emailQuestionNodes({ id: 'fix_email', texts, next: 'build_summary', isFix: true }),
      fix_items: setContextNode({ id: 'fix_items', values: { [CONTEXT_KEY.ORDER_ITEMS]: [] }, next: 'category' }),
      fix_name: questionNode({
        id: 'fix_name', questionType: 'text', contextKey: CONTEXT_KEY.ORDER_CUSTOMER_NAME, question: texts.reservation_ask_name,
        validation: { minLength: 2, maxLength: 120 }, next: 'build_summary',
      }),
      create: { ...actionNode({ id: 'create', kind: FLOW_ACTION.CREATE_ADVANCE_ORDER, params: { whenIncomplete: 'start', whenFailed: 'create_refused' }, next: 'confirmed' }), possibleNext: ['start', 'create_refused'] },
      create_refused: messageNode({ id: 'create_refused', text: `{{${CONTEXT_KEY.ORDER_ERROR}}}`, next: ANYTHING_ELSE }),
      confirmed: messageNode({ id: 'confirmed', text: texts.order_confirmed, next: 'confirmed_code' }),
      confirmed_code: messageNode({ id: 'confirmed_code', text: `\`\`\`{{${CONTEXT_KEY.ORDER_CODE}}}\`\`\``, next: ANYTHING_ELSE }),
      cancelled: messageNode({ id: 'cancelled', text: texts.flow_cancelled, next: ANYTHING_ELSE }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}
