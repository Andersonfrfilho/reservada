// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { STATE, fallback, say } from './commonReplies';
import type { BotContext, BotFaqEntry, ConversationData, StepParams, StepResult } from './engine.types';
import { COMMON_OPTION, REPLY_ID, buttonsMessage, choiceMessage, parseMorePage, textMessage } from './messageBuilders';

export const FAQ_STATE = 'faq';
const FAQ_MORE_PREFIX = 'faq';

export async function startFaq(params: { readonly context: BotContext; readonly page?: number }): Promise<StepResult> {
  const { context } = params;
  const entries = await context.ports.listFaq();
  if (entries.length === 0) {
    return {
      replies: [buttonsMessage({ body: say({ context, key: 'faq_empty' }), options: [COMMON_OPTION.HUMAN, COMMON_OPTION.MENU] })],
      state: STATE.MENU,
      data: {},
    };
  }
  const message = choiceMessage({
    body: say({ context, key: 'faq_intro' }),
    buttonText: 'Ver dúvidas',
    options: entries.map((entry) => ({ id: `${REPLY_ID.FAQ_PREFIX}${entry.id}`, title: `❓ ${entry.question}`, description: entry.question })),
    ...(params.page !== undefined || entries.length > 3 ? { page: params.page ?? 0, morePrefix: FAQ_MORE_PREFIX } : {}),
  });
  return { replies: [message], state: FAQ_STATE, data: {} };
}

export function answerFaq(params: { readonly context: BotContext; readonly entry: BotFaqEntry }): StepResult {
  return {
    replies: [
      textMessage(params.entry.answer),
      buttonsMessage({
        body: say({ context: params.context, key: 'anything_else' }),
        options: [{ id: REPLY_ID.FAQ_LIST, title: '❓ Outras dúvidas' }, COMMON_OPTION.MENU, COMMON_OPTION.HUMAN],
      }),
    ],
    state: STATE.MENU,
    data: {},
  };
}

export async function handleFaq(params: StepParams): Promise<StepResult> {
  const { input, context, data } = params;
  if (input.kind !== 'reply') return fallback({ context, data });
  const page = parseMorePage({ replyId: input.replyId, prefix: FAQ_MORE_PREFIX });
  if (page !== undefined) return startFaq({ context, page });
  return answerFaqById({ context, data, replyId: input.replyId });
}

export async function answerFaqById(params: { readonly context: BotContext; readonly data: ConversationData; readonly replyId: string }): Promise<StepResult> {
  const entryId = params.replyId.slice(REPLY_ID.FAQ_PREFIX.length);
  const entry = (await params.context.ports.listFaq()).find((candidate) => candidate.id === entryId);
  if (!entry) return startFaq({ context: params.context });
  return answerFaq({ context: params.context, entry });
}
