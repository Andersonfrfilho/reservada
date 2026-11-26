// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, FLOW_KEY, NAV_OPTION, NODE } from './botFlows.constant';
import {
  actionNode, checkNode, choiceNode, dateConfirmationNodes, dynamicChoiceNode, handoffNode, messageNode, questionNode, retryNode, setContextNode, textLengthGuardNodes, type BotFlowGraph, type BotTexts,
} from './flowNodes';
import { MAXIMUM_NOTES_LENGTH } from './actionInputs';
import { ANYTHING_ELSE } from './frontDeskFlows';
import { peopleQuestionNodes } from './peopleNodes';

const QUANTITY_OPTIONS = [['1', '🍽️ 1'], ['2', '🍽️ 2'], ['3', '🍽️ 3']] as const;
const ORDER_SUMMARY_TEXT = ['Confere seu pedido 👇', '', '*Resumo do pedido*', `{{${CONTEXT_KEY.ORDER_RECEIPT}}}`].join('\n');

export function buildOrderFlow(texts: BotTexts): BotFlowGraph {
  return {
    key: FLOW_KEY.ORDER, label: 'Pedido antecipado', startNodeId: 'start',
    nodes: {
      start: actionNode({ id: 'start', kind: FLOW_ACTION.START_ORDER, message: texts.order_intro, next: 'date' }),
      date: questionNode({
        id: 'date', questionType: 'date', contextKey: CONTEXT_KEY.ORDER_DATE, question: texts.order_ask_date,
        validation: { minDate: 'today' }, next: 'date_confirm',
      }),
      ...dateConfirmationNodes({ id: 'date', role: 'order', contextKey: CONTEXT_KEY.ORDER_DATE, next: 'check_day' }),
      check_day: actionNode({
        id: 'check_day', kind: FLOW_ACTION.CHECK_OPTIONS, params: { provider: CHOICE_PROVIDER.ORDER_CATEGORIES }, next: 'day_ok',
      }),
      day_ok: checkNode({ id: 'day_ok', whenPassed: 'time', whenFailed: 'no_items' }),
      no_items: messageNode({ id: 'no_items', text: texts.order_no_items_day, next: 'date' }),
      time: questionNode({
        id: 'time', questionType: 'text', contextKey: CONTEXT_KEY.ORDER_TIME, question: texts.order_ask_time, fallback: texts.invalid_time,
        validation: { maxLength: 20 }, hasHandoffKeywords: true, next: 'time_normalize',
      }),
      time_normalize: actionNode({ id: 'time_normalize', kind: FLOW_ACTION.NORMALIZE_ORDER_TIME, next: 'people' }),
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
      name_known: checkNode({ id: 'name_known', whenPassed: 'build_summary', whenFailed: 'name' }),
      name: questionNode({
        id: 'name', questionType: 'text', contextKey: CONTEXT_KEY.ORDER_CUSTOMER_NAME, question: texts.reservation_ask_name,
        validation: { minLength: 2, maxLength: 120 }, next: 'build_summary',
      }),
      build_summary: actionNode({ id: 'build_summary', kind: FLOW_ACTION.BUILD_ORDER_SUMMARY, next: 'summary' }),
      summary: choiceNode({
        id: 'summary', question: ORDER_SUMMARY_TEXT, options: [['confirm', '✅ Confirmar pedido'], NAV_OPTION.RESTART, NAV_OPTION.CANCEL],
        byAnswer: { confirm: 'create', restart: 'start', cancel: 'cancelled' }, fallback: texts.fallback,
      }),
      create: actionNode({ id: 'create', kind: FLOW_ACTION.CREATE_ADVANCE_ORDER, params: { whenIncomplete: 'start' }, next: 'confirmed' }),
      confirmed: messageNode({ id: 'confirmed', text: texts.order_confirmed, next: 'confirmed_code' }),
      confirmed_code: messageNode({ id: 'confirmed_code', text: `\`\`\`{{${CONTEXT_KEY.ORDER_CODE}}}\`\`\``, next: ANYTHING_ELSE }),
      cancelled: messageNode({ id: 'cancelled', text: texts.flow_cancelled, next: ANYTHING_ELSE }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}
