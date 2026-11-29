// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { botTextVariable } from '@/modules/notification/templates.constant';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import type { RescheduleState } from '@/modules/reservations/reservationReschedule.rules';
import { NotFoundError, ReservationDatesUnavailableError, ValidationError } from '@/shared/errors/AppError';

import type { BotFlowServices, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { loadOccasions } from './dateActions';
import { failedCheck, passedCheck, readText } from './flowContext';
import { describeReservationWhen, statusWord } from './myReservationData';
import { buildRescheduleSummaryText } from './myReservationSummary';
import {
  RescheduleLimitReachedError, RescheduleNotAllowedError, RescheduleTooLateError,
} from '@/modules/reservations/reservationReschedule.errors';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { countedWord } from '@/shared/i18n/botWords';

type FlowContext = Readonly<Record<string, unknown>>;
type Slot = { readonly checkIn: string; readonly checkOut: string | null; readonly time: string | null };

const DATE_KEYS = [CONTEXT_KEY.CHECK_IN, CONTEXT_KEY.CHECK_OUT, CONTEXT_KEY.TABLE_DATE, CONTEXT_KEY.TABLE_TIME];

// A table moves to a day and an hour; a stay, to a new check-in and check-out.
function readSlot(params: { readonly kind: string; readonly context: FlowContext }): Slot | undefined {
  const { context } = params;
  if (params.kind === 'restaurant') {
    const checkIn = readText(context, CONTEXT_KEY.TABLE_DATE);
    return checkIn ? { checkIn, checkOut: null, time: readText(context, CONTEXT_KEY.TABLE_TIME) ?? null } : undefined;
  }
  const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
  return checkIn ? { checkIn, checkOut: readText(context, CONTEXT_KEY.CHECK_OUT) ?? null, time: null } : undefined;
}

export function createMyRescheduleActions(services: BotFlowServices): FlowActions {
  const { botTexts, rescheduleService, tenantsService } = services;

  async function renderBlocked(params: { readonly tenantId: string; readonly state: RescheduleState }): Promise<string> {
    const { tenantId, state } = params;
    if (state.reason === 'too_late') {
      return botTexts.renderBotText({ tenantId, key: 'my_reschedule_too_late', variables: {
        minimumDays: String(state.minimumDays), daysWord: countedWord({ locale: currentBotLocale(), noun: 'day', count: state.minimumDays }),
      } });
    }
    if (state.reason === 'limit') {
      return botTexts.renderBotText({ tenantId, key: 'my_reschedule_limit', variables: {
        maximumChanges: String(state.maximumChanges), changesWord: countedWord({ locale: currentBotLocale(), noun: 'change', count: state.maximumChanges }),
      } });
    }
    return botTexts.renderBotText({ tenantId, key: 'my_reschedule_not_allowed' });
  }

  // Refusals that are an answer for the guest, not a failure: they read as text and the chat goes back to the options.
  async function renderRefusal(params: { readonly tenantId: string; readonly phone: string; readonly code: string; readonly error: unknown }): Promise<string | undefined> {
    const { tenantId, error } = params;
    if (error instanceof ReservationDatesUnavailableError) return botTexts.renderBotText({ tenantId, key: 'my_reschedule_unavailable' });
    if (error instanceof ValidationError) {
      return botTexts.renderBotText({ tenantId, key: 'my_reschedule_invalid', variables: { reason: error.message.replace(/[.!]+$/, '') } });
    }
    if (error instanceof NotFoundError) return botTexts.renderBotText({ tenantId, key: 'my_reservation_none' });
    if (error instanceof RescheduleTooLateError || error instanceof RescheduleLimitReachedError || error instanceof RescheduleNotAllowedError) {
      const { state } = await rescheduleService.describeForPhone({ tenant: await tenantsService.findById(tenantId), phone: params.phone, reservationCode: params.code });
      return renderBlocked({ tenantId, state });
    }
    return undefined;
  }

  return {
    // Same rule the site applies (deadline and number of changes per reservation); a blocked reservation says why and goes back to the options.
    [FLOW_ACTION.START_MY_RESCHEDULE]: async ({ session, context }) => {
      const tenantId = session.companyId;
      const code = readText(context, CONTEXT_KEY.MY_RESERVATION_CODE) ?? '';
      try {
        const { row, state } = await rescheduleService.describeForPhone({ tenant: await tenantsService.findById(tenantId), phone: session.whatsappNumber, reservationCode: code });
        if (!state.isAllowed) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false, [CONTEXT_KEY.MY_RESCHEDULE_ERROR]: await renderBlocked({ tenantId, state }) } };
        const intro = await botTexts.renderBotText({ tenantId, key: 'my_reschedule_intro', variables: { reservationDates: describeReservationWhen(row) } });
        return { context: passedCheck({
          ...Object.fromEntries(DATE_KEYS.map((key) => [key, null])), [botTextVariable('my_reschedule_intro')]: intro,
        }) };
      } catch (error) {
        const refusal = await renderRefusal({ tenantId, phone: session.whatsappNumber, code, error });
        if (refusal === undefined) throw error;
        return { context: { [CONTEXT_KEY.CHECK_PASSED]: false, [CONTEXT_KEY.MY_RESCHEDULE_ERROR]: refusal } };
      }
    },
    // The new dates are checked as the real change will check them; only dates that would be accepted reach the summary.
    [FLOW_ACTION.CHECK_MY_RESCHEDULE_SLOT]: async ({ session, context }) => {
      const tenantId = session.companyId;
      const code = readText(context, CONTEXT_KEY.MY_RESERVATION_CODE) ?? '';
      const kind = readText(context, CONTEXT_KEY.MY_RESERVATION_KIND) ?? 'lodging';
      const slot = readSlot({ kind, context });
      try {
        const { row } = await rescheduleService.describeForPhone({ tenant: await tenantsService.findById(tenantId), phone: session.whatsappNumber, reservationCode: code });
        if (!slot) throw new ValidationError('Escolha as novas datas');
        await rescheduleService.validateNewSlot({ tenant: await tenantsService.findById(tenantId), row, slot });
        const occasions = await loadOccasions({ services, tenantId, isoDates: [row.checkIn, slot.checkIn, ...(row.checkOut ? [row.checkOut] : []), ...(slot.checkOut ? [slot.checkOut] : [])] });
        const next: Pick<ReservationRow, 'kind' | 'checkIn' | 'checkOut' | 'reservedTime'> = { kind: row.kind, checkIn: slot.checkIn, checkOut: row.kind === 'restaurant' ? null : slot.checkOut, reservedTime: slot.time };
        return { context: passedCheck({ [CONTEXT_KEY.MY_RESCHEDULE_SUMMARY]: buildRescheduleSummaryText({ row, next, occasions }) }) };
      } catch (error) {
        const refusal = await renderRefusal({ tenantId, phone: session.whatsappNumber, code, error });
        if (refusal === undefined) throw error;
        return { context: { ...failedCheck(context), ...Object.fromEntries(DATE_KEYS.map((key) => [key, null])), [CONTEXT_KEY.MY_RESCHEDULE_ERROR]: refusal } };
      }
    },
    [FLOW_ACTION.APPLY_MY_RESCHEDULE]: async ({ node, session, context }) => {
      const tenantId = session.companyId;
      const code = readText(context, CONTEXT_KEY.MY_RESERVATION_CODE) ?? '';
      const slot = readSlot({ kind: readText(context, CONTEXT_KEY.MY_RESERVATION_KIND) ?? 'lodging', context });
      const whenFailed = String(node.actionParams?.['whenFailed'] ?? '');
      if (!slot) return { next: String(node.actionParams?.['whenIncomplete'] ?? whenFailed) };
      try {
        const result = await rescheduleService.rescheduleByPhone({ tenant: await tenantsService.findById(tenantId), phone: session.whatsappNumber, reservationCode: code, ...slot });
        const done = await botTexts.renderBotText({ tenantId, key: 'my_reschedule_done', variables: {
          newDates: describeReservationWhen({ kind: readText(context, CONTEXT_KEY.MY_RESERVATION_KIND) ?? 'lodging', checkIn: result.checkIn, checkOut: result.checkOut, reservedTime: result.reservedTime }),
          statusWord: statusWord(result.status),
        } });
        return { context: { [botTextVariable('my_reschedule_done')]: done } };
      } catch (error) {
        const refusal = await renderRefusal({ tenantId, phone: session.whatsappNumber, code, error });
        if (refusal === undefined) throw error;
        return { context: { [CONTEXT_KEY.MY_RESCHEDULE_ERROR]: refusal }, next: whenFailed };
      }
    },
  };
}
