// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';

import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, type PartyContext } from './botFlows.constant';
import { actionNode, checkNode, choiceNode, handoffKeywordRoutes, messageNode, questionNode, retryNode, type BotTexts } from './flowNodes';
import { peopleQuestionNodes, type PeopleCategory } from './peopleNodes';

const LIST_BUTTON = 'Escolher';

// "Quantos adultos?" → "E crianças?" → (with children) "Quais as idades?". `id` is the adults list; the total lands in `keys.total`.
// Every id hangs from `id` with `${id}_…`, so a flow can place two of these (the ask and the fix) without clashing.
export function partyQuestionNodes(params: {
  readonly id: string;
  readonly texts: BotTexts;
  readonly keys: PartyContext;
  readonly category: PeopleCategory;
  readonly next: string;
  // Stays ask whether a baby needs a crib; a table does not.
  readonly hasCribQuestion?: boolean;
}): Record<string, FlowNodeData> {
  const { id, texts, keys } = params;
  const children = `${id}_children`;
  const settle = `${id}_settle`;
  const ages = `${id}_ages`;
  const actionParams = { category: params.category, keys };
  return {
    ...peopleQuestionNodes({ id, texts, contextKey: keys.adults, category: params.category, question: texts.reservation_ask_adults, next: children, unit: 'adult' }),
    [children]: {
      id: children, type: 'dynamic_choice', choiceProvider: CHOICE_PROVIDER.CHILDREN_COUNTS, contextKey: keys.children, question: texts.party_ask_children,
      listButtonLabel: LIST_BUTTON, fallbackMessage: texts.invalid_number, unmatchedChoice: 'default', matchByPosition: false, actionParams,
      next: { byAnswer: {}, byKeyword: handoffKeywordRoutes(), default: `${children}_resolve` },
    },
    [`${children}_resolve`]: actionNode({ id: `${children}_resolve`, kind: FLOW_ACTION.RESOLVE_CHILDREN, params: actionParams, next: `${children}_ok` }),
    [`${children}_ok`]: checkNode({ id: `${children}_ok`, whenPassed: settle, whenFailed: `${children}_retry` }),
    [`${children}_retry`]: retryNode({ id: `${children}_retry`, retry: `${children}_invalid` }),
    [`${children}_invalid`]: messageNode({ id: `${children}_invalid`, text: `{{${CONTEXT_KEY.PEOPLE_ERROR}}}`, next: children }),
    // Passes when there is nobody to ask an age of; otherwise the check fails into the ages question.
    [settle]: actionNode({ id: settle, kind: FLOW_ACTION.SETTLE_PARTY, params: actionParams, next: `${settle}_ok` }),
    [`${settle}_ok`]: checkNode({ id: `${settle}_ok`, whenPassed: params.next, whenFailed: ages }),
    [ages]: questionNode({
      id: ages, questionType: 'text', contextKey: keys.agesText, question: texts.party_ask_ages, validation: { maxLength: 80 }, hasHandoffKeywords: true, next: `${ages}_parse`,
    }),
    [`${ages}_parse`]: actionNode({ id: `${ages}_parse`, kind: FLOW_ACTION.PARSE_CHILD_AGES, params: actionParams, next: `${ages}_ok` }),
    [`${ages}_ok`]: checkNode({ id: `${ages}_ok`, whenPassed: `${ages}_ack`, whenFailed: `${ages}_retry` }),
    [`${ages}_retry`]: retryNode({ id: `${ages}_retry`, retry: `${ages}_invalid` }),
    [`${ages}_invalid`]: messageNode({ id: `${ages}_invalid`, text: `{{${CONTEXT_KEY.PEOPLE_ERROR}}}`, next: ages }),
    [`${ages}_ack`]: messageNode({ id: `${ages}_ack`, text: `{{${CONTEXT_KEY.PARTY_ACK}}}`, next: params.hasCribQuestion ? `${ages}_babies` : params.next }),
    ...(params.hasCribQuestion ? cribNodes({ id: ages, texts, keys, actionParams, next: params.next }) : {}),
  };
}

// "Precisa de berço para o bebê?" only when some child is a baby (0-2): Sim = one crib per baby.
function cribNodes(params: { readonly id: string; readonly texts: BotTexts; readonly keys: PartyContext; readonly actionParams: Record<string, unknown>; readonly next: string }): Record<string, FlowNodeData> {
  const { id, keys } = params;
  return {
    [`${id}_babies`]: actionNode({ id: `${id}_babies`, kind: FLOW_ACTION.CHECK_BABIES, params: params.actionParams, next: `${id}_babies_ok` }),
    [`${id}_babies_ok`]: checkNode({ id: `${id}_babies_ok`, whenPassed: `${id}_crib`, whenFailed: params.next }),
    [`${id}_crib`]: choiceNode({
      id: `${id}_crib`, question: `{{${CONTEXT_KEY.CRIB_QUESTION}}}`, options: [['yes', 'Sim'], ['no', 'Não']], contextKey: keys.cribAnswer,
      byAnswer: { yes: `${id}_crib_set`, no: `${id}_crib_set` }, fallback: params.texts.fallback,
    }),
    [`${id}_crib_set`]: actionNode({ id: `${id}_crib_set`, kind: FLOW_ACTION.SET_CRIBS, params: params.actionParams, next: params.next }),
  };
}
