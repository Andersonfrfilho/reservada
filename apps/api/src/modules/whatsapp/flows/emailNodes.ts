// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';

import { CONTEXT_KEY, FLOW_ACTION, NAV_OPTION } from './botFlows.constant';
import { actionNode, checkNode, choiceNode, messageNode, retryNode, setContextNode, type BotTexts } from './flowNodes';

// The optional e-mail question before the summary: skipped when the contact already has an address on file, "Pular" leaves it empty, a typo asks again.
// `isFix` is the entry from the summary's "Corrigir": it always asks (no lookup) and goes back to `next`.
export function emailQuestionNodes(params: { readonly id: string; readonly texts: BotTexts; readonly next: string; readonly isFix?: boolean }): Record<string, FlowNodeData> {
  const { id, next } = params;
  return {
    ...(params.isFix ? {} : {
      [id]: actionNode({ id, kind: FLOW_ACTION.RESOLVE_GUEST_EMAIL, next: `${id}_known` }),
      [`${id}_known`]: checkNode({ id: `${id}_known`, whenPassed: next, whenFailed: `${id}_ask` }),
    }),
    [`${id}_ask`]: choiceNode({
      id: `${id}_ask`, question: params.texts.ask_email, options: [NAV_OPTION.SKIP_EMAIL], contextKey: CONTEXT_KEY.GUEST_EMAIL, acceptsFreeText: true,
      byAnswer: { skip: `${id}_skip` }, defaultNext: `${id}_check`, fallback: params.texts.fallback,
    }),
    [`${id}_skip`]: setContextNode({ id: `${id}_skip`, values: { [CONTEXT_KEY.GUEST_EMAIL]: null, [CONTEXT_KEY.GUEST_EMAIL_ASKED]: true }, next }),
    [`${id}_check`]: actionNode({ id: `${id}_check`, kind: FLOW_ACTION.CHECK_GUEST_EMAIL, next: `${id}_ok` }),
    [`${id}_ok`]: checkNode({ id: `${id}_ok`, whenPassed: next, whenFailed: `${id}_retry` }),
    [`${id}_retry`]: retryNode({ id: `${id}_retry`, retry: `${id}_invalid` }),
    [`${id}_invalid`]: messageNode({ id: `${id}_invalid`, text: params.texts.invalid_email, next: `${id}_ask` }),
  };
}
