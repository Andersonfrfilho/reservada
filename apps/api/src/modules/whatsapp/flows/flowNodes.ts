// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { FLOW_ACTION_KIND, type FlowNodeData, type FlowNodeNext } from '@adatechnology/meta-whatsapp-contracts';

import type { BotTextKey } from '@/modules/bot/shared/botTexts.constant';

import { CONTEXT_KEY, FLOW_ACTION, HANDOFF_KEYWORDS, MAXIMUM_INVALID_ANSWERS, NODE } from './botFlows.constant';

const CHECK_PASSED = CONTEXT_KEY.CHECK_PASSED;
const INVALID_COUNT = CONTEXT_KEY.INVALID_COUNT;

export type BotTexts = Readonly<Record<BotTextKey, string>>;

export type BotFlowGraph = {
  readonly key: string;
  readonly label: string;
  readonly startNodeId: string;
  readonly nodes: Record<string, FlowNodeData>;
};

export type ChoiceOption = readonly [string, string];

export function messageNode(params: { readonly id: string; readonly text: string; readonly next?: string }): FlowNodeData {
  return { id: params.id, type: 'action', directMessage: params.text, ...(params.next ? { next: params.next } : {}) };
}

export function actionNode(params: {
  readonly id: string;
  readonly kind: string;
  readonly next?: string;
  readonly params?: Record<string, unknown>;
  readonly message?: string;
}): FlowNodeData {
  return {
    id: params.id, type: 'action', actionKind: params.kind,
    ...(params.params ? { actionParams: params.params } : {}),
    ...(params.message ? { directMessage: params.message } : {}),
    ...(params.next ? { next: params.next } : {}),
  };
}

export function setContextNode(params: { readonly id: string; readonly values: Record<string, unknown>; readonly next: string }): FlowNodeData {
  return actionNode({ id: params.id, kind: FLOW_ACTION.SET_CONTEXT, params: { values: params.values }, next: params.next });
}

// Handoff texts come from the tenant texts, so the panel edits reach this node.
export function handoffNode(texts: BotTexts): FlowNodeData {
  return actionNode({
    id: NODE.HANDOFF, kind: FLOW_ACTION_KIND.HANDOFF,
    params: { message: texts.human_in_hours, outOfHoursMessage: texts.human_out_of_hours },
  });
}

export function handoffKeywordRoutes(): Record<string, string> {
  return Object.fromEntries(HANDOFF_KEYWORDS.map((keyword) => [keyword, NODE.HANDOFF]));
}

export function choiceNode(params: {
  readonly id: string;
  readonly question: string;
  readonly options: readonly ChoiceOption[];
  readonly byAnswer: Record<string, string>;
  readonly fallback: string;
  readonly defaultNext?: string;
  readonly byKeyword?: Record<string, string>;
  readonly contextKey?: string;
  readonly acceptsFreeText?: boolean;
  readonly listButtonLabel?: string;
  readonly descriptions?: Record<string, string>;
}): FlowNodeData {
  const optionDetails = Object.fromEntries(Object.entries(params.descriptions ?? {}).map(([id, description]) => [id, { description }]));
  const next: FlowNodeNext = {
    byAnswer: params.byAnswer,
    // Free-text answers (name, notes) may mention "atendente" without asking for one.
    byKeyword: params.acceptsFreeText ? { ...params.byKeyword } : { ...handoffKeywordRoutes(), ...params.byKeyword },
    default: params.defaultNext ?? params.id,
  };
  return {
    id: params.id, type: 'menu', question: params.question, options: params.options.map(([id, title]) => [id, title]),
    fallbackMessage: params.fallback, next,
    ...(Object.keys(optionDetails).length > 0 ? { optionDetails } : {}),
    ...(params.contextKey ? { contextKey: params.contextKey } : {}),
    ...(params.acceptsFreeText ? { unmatchedChoice: 'default' as const } : {}),
    ...(params.listButtonLabel ? { listButtonLabel: params.listButtonLabel } : {}),
  };
}

export function dynamicChoiceNode(params: {
  readonly id: string;
  readonly provider: string;
  readonly contextKey: string;
  readonly question: string;
  readonly listButtonLabel: string;
  readonly fallback: string;
  readonly next: string;
  // A typed answer that matches no row goes on (to `next`) instead of re-asking, with the text as the answer.
  readonly unmatchedChoice?: 'default';
  readonly matchByPosition?: boolean;
}): FlowNodeData {
  return {
    ...(params.unmatchedChoice ? { unmatchedChoice: params.unmatchedChoice } : {}), ...(params.matchByPosition === undefined ? {} : { matchByPosition: params.matchByPosition }),
    id: params.id, type: 'dynamic_choice', choiceProvider: params.provider, contextKey: params.contextKey,
    question: params.question, listButtonLabel: params.listButtonLabel, fallbackMessage: params.fallback,
    next: { byAnswer: {}, byKeyword: handoffKeywordRoutes(), default: params.next },
  };
}

export function questionNode(params: {
  readonly id: string;
  readonly questionType: 'date' | 'int' | 'text' | 'time';
  readonly contextKey: string;
  readonly question: string;
  readonly next: string;
  readonly validation?: FlowNodeData['validation'];
  readonly fallback?: string;
  readonly hasHandoffKeywords?: boolean;
}): FlowNodeData {
  const keywordRoutes = (params.hasHandoffKeywords ?? params.questionType !== 'text') ? handoffKeywordRoutes() : undefined;
  return {
    id: params.id, type: 'question', questionType: params.questionType, contextKey: params.contextKey, question: params.question,
    ...(params.validation ? { validation: params.validation } : {}),
    ...(params.fallback ? { fallbackMessage: params.fallback } : {}),
    next: keywordRoutes ? { byAnswer: {}, byKeyword: keywordRoutes, default: params.next } : params.next,
  };
}

// Actions report their check in `checkPassed`; a condition right after keeps every branch visible in the editor.
export function checkNode(params: { readonly id: string; readonly whenPassed: string; readonly whenFailed: string }): FlowNodeData {
  return conditionNode({ id: params.id, contextKey: CHECK_PASSED, value: 'true', whenTrue: params.whenPassed, whenFalse: params.whenFailed });
}

export function conditionNode(params: {
  readonly id: string;
  readonly contextKey: string;
  readonly value: string;
  readonly whenTrue: string;
  readonly whenFalse: string;
  readonly operator?: '==' | '>=';
}): FlowNodeData {
  return {
    id: params.id, type: 'condition', conditionContextKey: params.contextKey, conditionOperator: params.operator ?? '==',
    conditionValue: params.value, next: { byAnswer: { true: params.whenTrue, false: params.whenFalse }, default: params.whenFalse },
  };
}

// After a failed app check: a second wrong answer calls the team, like the runner does for its own questions.
export function retryNode(params: { readonly id: string; readonly retry: string }): FlowNodeData {
  return conditionNode({
    id: params.id, contextKey: INVALID_COUNT, operator: '>=', value: String(MAXIMUM_INVALID_ANSWERS), whenTrue: NODE.HANDOFF, whenFalse: params.retry,
  });
}

// Free text typed into a choice node: refuse over-long answers with the text and ask again, instead of failing at the action.
export function textLengthGuardNodes(params: {
  readonly id: string;
  readonly contextKey: string;
  readonly maximum: number;
  readonly text: string;
  readonly whenPassed: string;
  readonly askAgain: string;
}): Record<string, FlowNodeData> {
  const { id } = params;
  return {
    [id]: actionNode({ id, kind: FLOW_ACTION.CHECK_TEXT_LENGTH, params: { contextKey: params.contextKey, maximum: params.maximum }, next: `${id}_ok` }),
    [`${id}_ok`]: checkNode({ id: `${id}_ok`, whenPassed: params.whenPassed, whenFailed: `${id}_retry` }),
    [`${id}_retry`]: retryNode({ id: `${id}_retry`, retry: `${id}_too_long` }),
    [`${id}_too_long`]: messageNode({ id: `${id}_too_long`, text: params.text, next: params.askAgain }),
  };
}

// After a date answer: say the weekday (and holiday, nights) back, then continue to `next`.
export function dateConfirmationNodes(params: {
  readonly id: string;
  readonly role: 'checkIn' | 'checkOut' | 'event' | 'order' | 'table';
  readonly contextKey: string;
  readonly next: string;
}): Record<string, FlowNodeData> {
  const { id } = params;
  return {
    [`${id}_confirm`]: actionNode({ id: `${id}_confirm`, kind: FLOW_ACTION.DESCRIBE_DATE, params: { role: params.role, contextKey: params.contextKey }, next: `${id}_say` }),
    [`${id}_say`]: messageNode({ id: `${id}_say`, text: `{{${CONTEXT_KEY.DATE_CONFIRMATION}}}`, next: params.next }),
  };
}

// Right after the arrival is confirmed: a departure typed in the same message ("23/12\n26/12") is applied here and its question skipped;
// when it cannot be used, the reason (if any) is said and the flow goes on to `failedNext`.
export function pendingCheckOutNodes(params: { readonly id: string; readonly passedNext: string; readonly failedNext: string }): Record<string, FlowNodeData> {
  const { id } = params;
  return {
    [`${id}_pending`]: actionNode({ id: `${id}_pending`, kind: FLOW_ACTION.APPLY_PENDING_CHECKOUT, next: `${id}_pending_ok` }),
    [`${id}_pending_ok`]: checkNode({ id: `${id}_pending_ok`, whenPassed: params.passedNext, whenFailed: `${id}_pending_note` }),
    [`${id}_pending_note`]: messageNode({ id: `${id}_pending_note`, text: `{{${CONTEXT_KEY.PENDING_CHECKOUT_NOTE}}}`, next: params.failedNext }),
  };
}

// Text with a button that opens `url` (both accept `{{variable}}`); with no link after filling, nothing is sent and the flow moves on.
export function ctaUrlNode(params: {
  readonly id: string;
  readonly body: string;
  readonly displayText: string;
  readonly url: string;
  readonly next?: string;
}): FlowNodeData {
  return actionNode({
    id: params.id, kind: FLOW_ACTION_KIND.SEND_CTA_URL, params: { body: params.body, displayText: params.displayText, url: params.url },
    ...(params.next ? { next: params.next } : {}),
  });
}

// "📍 Como chegar": loads the tenant's location into the context, then the native location message (skipped when the tenant has none).
export function locationNodes(params: { readonly id: string; readonly next: string }): Record<string, FlowNodeData> {
  const { id } = params;
  const variable = (key: string): string => `{{${key}}}`;
  return {
    [id]: actionNode({ id, kind: FLOW_ACTION.LOAD_LOCATION, next: `${id}_send` }),
    [`${id}_send`]: actionNode({
      id: `${id}_send`, kind: FLOW_ACTION_KIND.SEND_LOCATION, next: params.next,
      params: {
        latitude: variable(CONTEXT_KEY.LOCATION_LATITUDE), longitude: variable(CONTEXT_KEY.LOCATION_LONGITUDE),
        name: variable(CONTEXT_KEY.LOCATION_NAME), address: variable(CONTEXT_KEY.LOCATION_ADDRESS),
      },
    }),
  };
}
