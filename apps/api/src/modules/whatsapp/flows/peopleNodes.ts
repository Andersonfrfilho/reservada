// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';

import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, MAXIMUM_GUESTS, PEOPLE_CHOICE } from './botFlows.constant';
import { actionNode, checkNode, handoffKeywordRoutes, messageNode, questionNode, retryNode, type BotTexts } from './flowNodes';

export type PeopleCategory = 'lodging' | 'event' | 'reservation' | 'order';

const LIST_BUTTON = 'Escolher';

// "Quantas pessoas?" as a list of shortcuts; a typed number still works. `id` is the list node, the rest hang from it with `${id}_…`.
export function peopleQuestionNodes(params: {
  readonly id: string;
  readonly texts: BotTexts;
  readonly contextKey: string;
  readonly category: PeopleCategory;
  readonly question: string;
  readonly next: string;
  readonly unit?: 'adult' | 'person';
}): Record<string, FlowNodeData> {
  const { id, texts, contextKey } = params;
  return {
    [id]: {
      id, type: 'dynamic_choice', choiceProvider: CHOICE_PROVIDER.PEOPLE_COUNTS, contextKey, question: params.question,
      listButtonLabel: LIST_BUTTON, fallbackMessage: texts.invalid_number, unmatchedChoice: 'default', matchByPosition: false,
      actionParams: { category: params.category, unit: params.unit ?? 'person' },
      next: { byAnswer: {}, byKeyword: handoffKeywordRoutes(), default: `${id}_resolve` },
    },
    [`${id}_resolve`]: { ...actionNode({
      id: `${id}_resolve`, kind: FLOW_ACTION.RESOLVE_PEOPLE,
      params: { contextKey, category: params.category, rangeNode: `${id}_range`, moreNode: `${id}_more` }, next: `${id}_ok`,
    }), possibleNext: [`${id}_range`, `${id}_more`] },
    [`${id}_ok`]: checkNode({ id: `${id}_ok`, whenPassed: params.next, whenFailed: `${id}_retry` }),
    [`${id}_retry`]: retryNode({ id: `${id}_retry`, retry: `${id}_invalid` }),
    [`${id}_invalid`]: messageNode({ id: `${id}_invalid`, text: `{{${CONTEXT_KEY.PEOPLE_ERROR}}}`, next: id }),
    [`${id}_range`]: questionNode({
      id: `${id}_range`, questionType: 'int', contextKey, question: texts.people_ask_exact_range,
      validation: { min: PEOPLE_CHOICE.RANGE_MINIMUM, max: PEOPLE_CHOICE.RANGE_MAXIMUM }, fallback: texts.invalid_number, next: params.next,
    }),
    [`${id}_more`]: questionNode({
      id: `${id}_more`, questionType: 'int', contextKey, question: texts.people_ask_exact_more,
      validation: { min: PEOPLE_CHOICE.RANGE_MAXIMUM + 1, max: MAXIMUM_GUESTS }, fallback: texts.invalid_number, next: params.next,
    }),
  };
}
