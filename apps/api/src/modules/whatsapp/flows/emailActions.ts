// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { CHAT_CHANNEL, chatChannelOf } from '@/modules/siteChat/chatChannel';
import { findKnownGuestEmail } from '@/modules/guests/knownGuestEmail';

import type { BotFlowServices, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { failedCheck, passedCheck, readText } from './flowContext';

const MAXIMUM_EMAIL_LENGTH = 200;
const emailSchema = z.string().trim().max(MAXIMUM_EMAIL_LENGTH).email();

// What the flows store when a robot flow starts: the e-mail is asked again (or found again) for each new request.
export const EMAIL_KEYS_TO_CLEAR: readonly string[] = [CONTEXT_KEY.GUEST_EMAIL, CONTEXT_KEY.GUEST_EMAIL_ASKED];

export function readGuestEmail(context: Readonly<Record<string, unknown>>): string | null {
  return readText(context, CONTEXT_KEY.GUEST_EMAIL)?.trim().toLowerCase() ?? null;
}

export function createEmailActions(services: Pick<BotFlowServices, 'database'>): FlowActions {
  return {
    // The question is optional and goes unasked when the answer is already known: typed earlier in this request, skipped, or on file for this phone.
    [FLOW_ACTION.RESOLVE_GUEST_EMAIL]: async ({ session, context }) => {
      if (readText(context, CONTEXT_KEY.GUEST_EMAIL) || context[CONTEXT_KEY.GUEST_EMAIL_ASKED] === true) return { context: { [CONTEXT_KEY.CHECK_PASSED]: true } };
      const known = await findKnownGuestEmail({ executor: services.database, tenantId: session.companyId, whatsappNumber: session.whatsappNumber });
      return { context: known ? passedCheck({ [CONTEXT_KEY.GUEST_EMAIL]: known, [CONTEXT_KEY.GUEST_EMAIL_ASKED]: true }) : { [CONTEXT_KEY.CHECK_PASSED]: false } };
    },
    // Passes (the e-mail may be skipped) everywhere but the site chat, where the e-mail is the way the payment link reaches the guest.
    [FLOW_ACTION.REQUIRE_SITE_CHAT_EMAIL]: async ({ session }) => ({ context: chatChannelOf(session.whatsappNumber) === CHAT_CHANNEL.WEBCHAT ? { [CONTEXT_KEY.CHECK_PASSED]: false } : passedCheck() }),
    [FLOW_ACTION.CHECK_GUEST_EMAIL]: async ({ context }) => {
      const parsed = emailSchema.safeParse(readText(context, CONTEXT_KEY.GUEST_EMAIL) ?? '');
      if (!parsed.success) return { context: { ...failedCheck(context), [CONTEXT_KEY.GUEST_EMAIL]: null } };
      return { context: passedCheck({ [CONTEXT_KEY.GUEST_EMAIL]: parsed.data.toLowerCase(), [CONTEXT_KEY.GUEST_EMAIL_ASKED]: true }) };
    },
  };
}
