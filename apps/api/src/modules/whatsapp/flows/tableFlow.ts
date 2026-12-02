// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, FLOW_KEY, LINK_BUTTON, NAV_OPTION, NODE, PARTY_CONTEXT } from './botFlows.constant';
import {
  actionNode, checkNode, choiceNode, conditionNode, ctaUrlNode, dynamicChoiceNode, handoffNode, locationNodes, messageNode, questionNode, retryNode, type BotFlowGraph, type BotTexts,
} from './flowNodes';
import { ANYTHING_ELSE } from './frontDeskFlows';
import { emailQuestionNodes } from './emailNodes';
import { partyQuestionNodes } from './partyNodes';

const summaryText = (intro: string): string => [intro, '', `{{${CONTEXT_KEY.RESERVATION_RECEIPT}}}`].join('\n');

// The hour question and its check: `afterPassed` is where a valid hour leads; a refused hour says why and asks again.
export function timeNodes(params: { readonly prefix: string; readonly texts: BotTexts; readonly afterPassed: string }): ReturnType<typeof messageNode>[] {
  const { prefix, texts } = params;
  return [
    actionNode({ id: `${prefix}time`, kind: FLOW_ACTION.BUILD_TABLE_TIMES_HINT, next: `${prefix}time_hint_check` }),
    checkNode({ id: `${prefix}time_hint_check`, whenPassed: `${prefix}time_hint`, whenFailed: `${prefix}time_ask` }),
    messageNode({ id: `${prefix}time_hint`, text: `{{${CONTEXT_KEY.TABLE_TIMES_HINT}}}`, next: `${prefix}time_ask` }),
    questionNode({
      id: `${prefix}time_ask`, questionType: 'text', contextKey: CONTEXT_KEY.TABLE_TIME, question: texts.table_ask_time, fallback: texts.invalid_time,
      validation: { maxLength: 20 }, hasHandoffKeywords: true, next: `${prefix}time_check`,
    }),
    actionNode({ id: `${prefix}time_check`, kind: FLOW_ACTION.CHECK_TABLE_TIME, next: `${prefix}time_ok` }),
    checkNode({ id: `${prefix}time_ok`, whenPassed: params.afterPassed, whenFailed: `${prefix}time_retry` }),
    retryNode({ id: `${prefix}time_retry`, retry: `${prefix}time_error` }),
    messageNode({ id: `${prefix}time_error`, text: `{{${CONTEXT_KEY.TABLE_ERROR}}}`, next: `${prefix}time_ask` }),
  ];
}

// Table booking offered after a lodging request: days limited to the stay days the restaurant opens.
export function buildTableFlow(texts: BotTexts): BotFlowGraph {
  const nodes = [
    ...timeNodes({ prefix: '', texts, afterPassed: 'people' }),
    ...timeNodes({ prefix: 'fix_', texts, afterPassed: 'build_summary' }),
  ];
  return {
    key: FLOW_KEY.TABLE, label: 'Mesa durante a estadia', startNodeId: 'start',
    nodes: {
      ...Object.fromEntries(nodes.map((node) => [node.id, node])),
      start: actionNode({ id: 'start', kind: FLOW_ACTION.START_TABLE_BOOKING, next: 'day' }),
      day: dynamicChoiceNode({
        id: 'day', provider: CHOICE_PROVIDER.TABLE_DAYS, contextKey: CONTEXT_KEY.TABLE_DATE, question: texts.table_ask_day, listButtonLabel: 'Escolher', fallback: texts.fallback, next: 'time',
      }),
      ...partyQuestionNodes({ id: 'people', texts, keys: PARTY_CONTEXT.TABLE, category: 'order', next: 'resolve_name' }),
      resolve_name: actionNode({ id: 'resolve_name', kind: FLOW_ACTION.RESOLVE_TABLE_NAME, next: 'name_known' }),
      name_known: checkNode({ id: 'name_known', whenPassed: 'email', whenFailed: 'name' }),
      name: questionNode({
        id: 'name', questionType: 'text', contextKey: CONTEXT_KEY.GUEST_NAME, question: texts.reservation_ask_name,
        validation: { minLength: 2, maxLength: 120 }, next: 'email',
      }),
      ...emailQuestionNodes({ id: 'email', texts, next: 'build_summary' }),
      build_summary: actionNode({ id: 'build_summary', kind: FLOW_ACTION.BUILD_TABLE_SUMMARY, next: 'summary_text' }),
      summary_text: messageNode({ id: 'summary_text', text: summaryText(texts.summary_intro_table), next: 'summary_place' }),
      ...locationNodes({ id: 'summary_place', next: 'summary' }),
      summary: choiceNode({
        id: 'summary', question: texts.summary_buttons_question, options: [NAV_OPTION.CONFIRM, NAV_OPTION.FIX, NAV_OPTION.CANCEL],
        byAnswer: { confirm: 'create', fix: 'fix', cancel: 'cancelled' }, fallback: texts.fallback,
      }),
      fix: choiceNode({
        id: 'fix', question: texts.summary_fix_question,
        options: [['day', '📅 Dia'], ['time', '🕐 Horário'], ['people', '👥 Pessoas'], ['name', '🙋 Nome'], NAV_OPTION.EMAIL, NAV_OPTION.BACK_TO_SUMMARY],
        byAnswer: { day: 'fix_day', time: 'fix_time', people: 'fix_people', name: 'fix_name', email: 'fix_email_ask', back: 'build_summary' }, fallback: texts.fallback,
      }),
      // A new day may close the hour already chosen: the hour is checked again before the summary.
      fix_day: dynamicChoiceNode({
        id: 'fix_day', provider: CHOICE_PROVIDER.TABLE_DAYS, contextKey: CONTEXT_KEY.TABLE_DATE, question: texts.table_ask_day, listButtonLabel: 'Escolher', fallback: texts.fallback, next: 'fix_time_check',
      }),
      ...partyQuestionNodes({ id: 'fix_people', texts, keys: PARTY_CONTEXT.TABLE, category: 'order', next: 'build_summary' }),
      fix_name: questionNode({
        id: 'fix_name', questionType: 'text', contextKey: CONTEXT_KEY.GUEST_NAME, question: texts.reservation_ask_name,
        validation: { minLength: 2, maxLength: 120 }, next: 'build_summary',
      }),
      ...emailQuestionNodes({ id: 'fix_email', texts, next: 'build_summary', isFix: true }),
      create: { ...actionNode({ id: 'create', kind: FLOW_ACTION.CREATE_TABLE_BOOKING, params: { whenIncomplete: 'start' }, next: 'confirmed' }), possibleNext: ['start'] },
      confirmed: messageNode({ id: 'confirmed', text: texts.table_confirmed, next: 'confirmed_code' }),
      confirmed_code: messageNode({ id: 'confirmed_code', text: `\`\`\`{{${CONTEXT_KEY.TABLE_CODE}}}\`\`\``, next: 'confirmed_link_gate' }),
      // Someone with an account has the reservation linked already: the button opens the guest area instead of inviting to sign up.
      confirmed_link_gate: conditionNode({ id: 'confirmed_link_gate', contextKey: CONTEXT_KEY.ACCOUNT_LINKED, value: 'true', whenTrue: 'confirmed_link_account', whenFalse: 'confirmed_link' }),
      confirmed_link_account: ctaUrlNode({
        id: 'confirmed_link_account', body: texts.reservation_track_account, displayText: LINK_BUTTON.MY_ACCOUNT, url: `{{${CONTEXT_KEY.RESERVATION_CLAIM_URL}}}`, next: ANYTHING_ELSE,
      }),
      confirmed_link: ctaUrlNode({
        id: 'confirmed_link', body: texts.reservation_track, displayText: LINK_BUTTON.RESERVATION, url: `{{${CONTEXT_KEY.RESERVATION_CLAIM_URL}}}`, next: ANYTHING_ELSE,
      }),
      cancelled: messageNode({ id: 'cancelled', text: texts.flow_cancelled, next: ANYTHING_ELSE }),
      [NODE.HANDOFF]: handoffNode(texts),
    },
  };
}
