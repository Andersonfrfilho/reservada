// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { FLOW_DATE_LOCALE_PT_BR, type FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';
import { resolveFlowAnswer } from '@adatechnology/meta-whatsapp-module';

import { pendingCheckOut } from '@/modules/bot/shared/pendingCheckOut';
import type { BotTextKey } from '@/modules/bot/shared/botTexts.constant';
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import { stayTargetOf } from '@/modules/stayRules/stayTarget';
import { resolveStayRules } from '@/shared/booking/stayRules';
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

import type { BotFlowServices, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { passedCheck, readText } from './flowContext';
import { describeDateRefusal, findPackageOrUndefined, OTHER_DATE_ID } from './reservationActions';

const UNKNOWN_PACKAGE_ID = 'none';

// The departure question as the flow asks it, so the typed departure is judged by the same parser and the same minimum and "after the arrival" rules.
const CHECK_OUT_QUESTION: FlowNodeData = {
  id: 'checkout', type: 'question', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_OUT, question: '',
  validation: { minDate: 'today', afterContextKey: CONTEXT_KEY.CHECK_IN }, next: 'checkout_confirm',
};

// The arrival question as the flow asks it, to judge a date typed over the weekend list.
const CHECK_IN_QUESTION: FlowNodeData = {
  id: 'checkin', type: 'question', questionType: 'date', contextKey: CONTEXT_KEY.CHECK_IN, question: '',
  validation: { minDate: 'today' }, next: 'checkin_confirm',
};
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const REJECTION_TEXT: Readonly<Record<string, BotTextKey>> = {
  'before-min-date': 'past_date', 'not-after-reference': 'checkout_before_checkin', 'invalid-format': 'invalid_date',
};

export function createPendingCheckOutActions(services: BotFlowServices): FlowActions {
  const { botTexts, database, packagesService } = services;
  const failed = (note: string) => ({ context: { [CONTEXT_KEY.CHECK_PASSED]: false, [CONTEXT_KEY.PENDING_CHECKOUT_NOTE]: note } });
  return {
    // A weekend of the list becomes the arrival; "Outra data" goes to the date question; a date typed instead of picking is judged like an answer to it.
    [FLOW_ACTION.APPLY_WEEKEND_PICK]: async ({ session, context }) => {
      const pick = readText(context, CONTEXT_KEY.WEEKEND_PICK);
      const cleared = { [CONTEXT_KEY.WEEKEND_PICK]: null };
      if (!pick || pick === OTHER_DATE_ID) return { context: { ...cleared, [CONTEXT_KEY.CHECK_PASSED]: false, [CONTEXT_KEY.PENDING_CHECKOUT_NOTE]: '' } };
      if (ISO_DATE.test(pick)) return { context: { ...cleared, ...passedCheck({ [CONTEXT_KEY.CHECK_IN]: pick }) } };
      const tenantId = session.companyId;
      const decision = resolveFlowAnswer({
        node: CHECK_IN_QUESTION, answer: pick, isInteractiveReply: false, context,
        clock: { now: services.now(), locale: FLOW_DATE_LOCALE_PT_BR, timeZone: BUSINESS_TIME_ZONE },
      });
      if (decision.kind !== 'answer' || typeof decision.value !== 'string') {
        const key = REJECTION_TEXT[decision.kind === 'invalid' ? decision.rejection ?? 'invalid-format' : 'invalid-format'] ?? 'invalid_date';
        return { context: { ...cleared, ...failed(await botTexts.renderBotText({ tenantId, key, variables: {} })).context } };
      }
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const picked = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService, tenantId, packageId }) : undefined;
      const refusal = picked ? await describeDateRefusal({ services, tenantId, item: picked, checkIn: decision.value, checkOut: undefined }) : undefined;
      if (refusal !== undefined) return { context: { ...cleared, ...failed(refusal).context } };
      return { context: { ...cleared, ...passedCheck({ [CONTEXT_KEY.CHECK_IN]: decision.value }) } };
    },
    // The guest sent both dates at the arrival question: the departure is validated like an answer to its own question, and its question is skipped.
    [FLOW_ACTION.APPLY_PENDING_CHECKOUT]: async ({ session, context }) => {
      const typed = pendingCheckOut();
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      if (typed === undefined || !checkIn) return failed('');
      const tenantId = session.companyId;
      const packageId = readText(context, CONTEXT_KEY.PACKAGE_ID);
      const picked = packageId && packageId !== UNKNOWN_PACKAGE_ID ? await findPackageOrUndefined({ packagesService, tenantId, packageId }) : undefined;
      // A package of fixed length sets the departure itself, whatever was typed.
      if (picked?.category === 'lodging') {
        const calendar = await loadStayCalendar({ executor: database, tenantId });
        if (resolveStayRules({ target: stayTargetOf(picked), date: checkIn, calendar }).rules.nights !== null) return failed('');
      }
      const decision = resolveFlowAnswer({
        node: CHECK_OUT_QUESTION, answer: typed, isInteractiveReply: false, context,
        clock: { now: services.now(), locale: FLOW_DATE_LOCALE_PT_BR, timeZone: BUSINESS_TIME_ZONE },
      });
      if (decision.kind !== 'answer' || typeof decision.value !== 'string') {
        const key = REJECTION_TEXT[decision.kind === 'invalid' ? decision.rejection ?? 'invalid-format' : 'invalid-format'] ?? 'invalid_date';
        return failed(await botTexts.renderBotText({ tenantId, key, variables: {} }));
      }
      const refusal = picked ? await describeDateRefusal({ services, tenantId, item: picked, checkIn, checkOut: decision.value }) : undefined;
      if (refusal !== undefined) return failed(refusal);
      return { context: passedCheck({ [CONTEXT_KEY.CHECK_OUT]: decision.value, [CONTEXT_KEY.PENDING_CHECKOUT_NOTE]: '' }) };
    },
  };
}
