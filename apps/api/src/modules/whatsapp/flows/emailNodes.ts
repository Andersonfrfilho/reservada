// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';

import { CONTEXT_KEY, FLOW_ACTION, NAV_OPTION } from './botFlows.constant';
import { actionNode, checkNode, choiceNode, messageNode, questionNode, retryNode, setContextNode, type BotTexts } from './flowNodes';

// The optional e-mail question before the summary: skipped when the contact already has an address on file, "Pular" leaves it empty, a typo asks again.
// `isFix` is the entry from the summary's "Corrigir": it always asks (no lookup) and goes back to `next`.
export function emailQuestionNodes(params: { readonly id: string; readonly texts: BotTexts; readonly next: string; readonly isFix?: boolean }): Record<string, FlowNodeData> {
  const { id, next } = params;
  return {
    ...(params.isFix ? {} : {
      // The site chat has no phone of its own: the WhatsApp of the guest is asked first (WhatsApp and the guest area pass straight through).
      [id]: actionNode({ id, kind: FLOW_ACTION.RESOLVE_CONTACT_PHONE, next: `${id}_phone_known` }),
      [`${id}_phone_known`]: checkNode({ id: `${id}_phone_known`, whenPassed: `${id}_lookup`, whenFailed: `${id}_phone_ask` }),
      [`${id}_phone_ask`]: questionNode({ id: `${id}_phone_ask`, questionType: 'text', contextKey: CONTEXT_KEY.CONTACT_PHONE, question: params.texts.ask_contact_phone, validation: { minLength: 8, maxLength: 30 }, next: `${id}_phone_check` }),
      [`${id}_phone_check`]: actionNode({ id: `${id}_phone_check`, kind: FLOW_ACTION.CHECK_CONTACT_PHONE, next: `${id}_phone_ok` }),
      [`${id}_phone_ok`]: checkNode({ id: `${id}_phone_ok`, whenPassed: `${id}_lookup`, whenFailed: `${id}_phone_retry` }),
      [`${id}_phone_retry`]: retryNode({ id: `${id}_phone_retry`, retry: `${id}_phone_invalid` }),
      [`${id}_phone_invalid`]: messageNode({ id: `${id}_phone_invalid`, text: params.texts.invalid_contact_phone, next: `${id}_phone_ask` }),
      [`${id}_lookup`]: actionNode({ id: `${id}_lookup`, kind: FLOW_ACTION.RESOLVE_GUEST_EMAIL, next: `${id}_known` }),
      [`${id}_known`]: checkNode({ id: `${id}_known`, whenPassed: next, whenFailed: `${id}_ask` }),
    }),
    [`${id}_ask`]: choiceNode({
      id: `${id}_ask`, question: params.texts.ask_email, options: [NAV_OPTION.SKIP_EMAIL], contextKey: CONTEXT_KEY.GUEST_EMAIL, acceptsFreeText: true,
      byAnswer: { skip: `${id}_skip` }, defaultNext: `${id}_check`, fallback: params.texts.fallback,
    }),
    // On the site chat there is no WhatsApp to carry the payment link, so the e-mail is not optional there: "Pular" is answered with the reason and the question again.
    [`${id}_skip`]: actionNode({ id: `${id}_skip`, kind: FLOW_ACTION.REQUIRE_SITE_CHAT_EMAIL, next: `${id}_skip_gate` }),
    [`${id}_skip_gate`]: checkNode({ id: `${id}_skip_gate`, whenPassed: `${id}_skipped`, whenFailed: `${id}_required` }),
    [`${id}_skipped`]: setContextNode({ id: `${id}_skipped`, values: { [CONTEXT_KEY.GUEST_EMAIL]: null, [CONTEXT_KEY.GUEST_EMAIL_ASKED]: true }, next }),
    [`${id}_required`]: messageNode({ id: `${id}_required`, text: params.texts.email_required, next: `${id}_ask` }),
    [`${id}_check`]: actionNode({ id: `${id}_check`, kind: FLOW_ACTION.CHECK_GUEST_EMAIL, next: `${id}_ok` }),
    [`${id}_ok`]: checkNode({ id: `${id}_ok`, whenPassed: next, whenFailed: `${id}_retry` }),
    [`${id}_retry`]: retryNode({ id: `${id}_retry`, retry: `${id}_invalid` }),
    [`${id}_invalid`]: messageNode({ id: `${id}_invalid`, text: params.texts.invalid_email, next: `${id}_ask` }),
  };
}
