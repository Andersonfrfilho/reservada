// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import { guestAccounts, siteChatVisitors } from '@/infra/database/schema';
import { isSiteChatNumber } from '@/modules/siteChat/chatChannel';

import type { BotFlowServices, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { failedCheck, passedCheck, readText } from './flowContext';

const BRAZIL_PREFIX = '55';
const LOCAL_DIGITS = { minimum: 10, maximum: 11 } as const;

// A Brazilian phone typed any way ("(34) 99999-1234", "+55 34 9 9999 1234") as international digits; undefined when it is not one.
export function normalizeContactPhone(text: string): string | undefined {
  const digits = text.replace(/\D/g, '');
  const local = digits.startsWith(BRAZIL_PREFIX) && digits.length > LOCAL_DIGITS.maximum ? digits.slice(BRAZIL_PREFIX.length) : digits;
  if (local.length < LOCAL_DIGITS.minimum || local.length > LOCAL_DIGITS.maximum || local.startsWith('0')) return undefined;
  return `${BRAZIL_PREFIX}${local}`;
}

// The phone a request is recorded under: the sender in WhatsApp, the typed (or the guest account's) one in the site chats.
export function contactPhoneOf(params: { readonly whatsappNumber: string; readonly context: Readonly<Record<string, unknown>> }): string {
  if (!isSiteChatNumber(params.whatsappNumber)) return params.whatsappNumber;
  return readText(params.context, CONTEXT_KEY.CONTACT_PHONE) ?? params.whatsappNumber;
}

export function createContactPhoneActions(services: Pick<BotFlowServices, 'database'>): FlowActions {
  return {
    // WhatsApp knows the number; the guest-area chat takes the account's; only the open site chat asks.
    [FLOW_ACTION.RESOLVE_CONTACT_PHONE]: async ({ session, context }) => {
      if (!isSiteChatNumber(session.whatsappNumber) || readText(context, CONTEXT_KEY.CONTACT_PHONE)) return { context: { [CONTEXT_KEY.CHECK_PASSED]: true } };
      const [visitor] = await services.database.select({ phone: guestAccounts.phone }).from(siteChatVisitors)
        .innerJoin(guestAccounts, eq(guestAccounts.id, siteChatVisitors.guestAccountId))
        .where(and(eq(siteChatVisitors.tenantId, session.companyId), eq(siteChatVisitors.whatsappNumber, session.whatsappNumber)));
      const phone = visitor ? normalizeContactPhone(visitor.phone) : undefined;
      return { context: phone ? passedCheck({ [CONTEXT_KEY.CONTACT_PHONE]: phone }) : { [CONTEXT_KEY.CHECK_PASSED]: false } };
    },
    [FLOW_ACTION.CHECK_CONTACT_PHONE]: async ({ context }) => {
      const phone = normalizeContactPhone(readText(context, CONTEXT_KEY.CONTACT_PHONE) ?? '');
      return { context: phone ? passedCheck({ [CONTEXT_KEY.CONTACT_PHONE]: phone }) : { ...failedCheck(context), [CONTEXT_KEY.CONTACT_PHONE]: null } };
    },
  };
}
