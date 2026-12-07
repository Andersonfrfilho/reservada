// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CLAIM_PAGE_PATH } from '@/modules/guests/reservationClaims.service';
import { LIVE_RESERVATION_STATUSES } from '@/modules/reservations/reservation.types';
import { countCompanionsByReservation } from '@/modules/reservations/reservationCompanions.queries';
import { botTextVariable } from '@/modules/notification/templates.constant';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { loadOccasions } from './dateActions';
import { listRow, pageOf, passedCheck, readText } from './flowContext';
import { loadTenantPlace } from './locationActions';
import {
  describeReservationPackage, describeReservationWhen, findActiveReservation, listActiveReservations, loadTimezone, reservationKindLabel,
} from './myReservationData';
import { buildMyReservationSummaryText } from './myReservationSummary';
import { dayTitle, readDays } from './tableActions';

const MAXIMUM_STAY_DAYS = 31;

export function createMyReservationProviders(services: BotFlowServices): ChoiceProviders {
  return {
    [CHOICE_PROVIDER.MY_RESERVATIONS]: async ({ session, page, pageSize }) => {
      const rows = await listActiveReservations({ services, tenantId: session.companyId, phone: session.whatsappNumber });
      const options = rows.map((row) => listRow({
        id: row.code, title: `🧳 ${row.code}`,
        description: `${reservationKindLabel(row.kind)} · ${describeReservationWhen(row)} · ${describeReservationPackage(row)}`,
      }));
      return pageOf({ options, page, pageSize });
    },
    [CHOICE_PROVIDER.STAY_ORDER_DAYS]: async ({ context, page, pageSize }) => pageOf({
      options: readDays(context, CONTEXT_KEY.ORDER_STAY_DAYS).map((day) => listRow({ id: day, title: `🍽️ ${dayTitle(day)}` })), page, pageSize,
    }),
  };
}

export function createMyReservationActions(services: BotFlowServices): FlowActions {
  const { database, botTexts, reservationClaimsService } = services;
  return {
    // At the menu entry and at the start of "Minha reserva": how many reservations the number has (and the one to mention when it is a single one).
    [FLOW_ACTION.CHECK_MY_RESERVATIONS]: async ({ session }) => {
      const rows = await listActiveReservations({ services, tenantId: session.companyId, phone: session.whatsappNumber });
      const [only] = rows;
      const isSingle = rows.length === 1 && only !== undefined;
      const mention = isSingle
        ? await botTexts.renderBotText({
          tenantId: session.companyId, key: 'menu_my_reservation_one',
          variables: { reservationDates: describeReservationWhen(only), packageName: describeReservationPackage(only) },
        })
        : '';
      return { context: {
        [CONTEXT_KEY.CHECK_PASSED]: rows.length > 0, [CONTEXT_KEY.MY_RESERVATION_COUNT]: rows.length, [CONTEXT_KEY.MY_RESERVATION_SINGLE]: isSingle,
        [CONTEXT_KEY.MY_RESERVATION_CODE]: isSingle ? only.code : null, [botTextVariable('menu_my_reservation_one')]: mention,
      } };
    },
    [FLOW_ACTION.LOAD_MY_RESERVATION]: async ({ session, context }) => {
      const tenantId = session.companyId;
      const row = await findActiveReservation({ services, tenantId, phone: session.whatsappNumber, code: readText(context, CONTEXT_KEY.MY_RESERVATION_CODE) });
      if (!row) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      const [occasions, place, companions] = await Promise.all([
        loadOccasions({ services, tenantId, isoDates: [row.checkIn, ...(row.checkOut ? [row.checkOut] : [])] }),
        loadTenantPlace({ services, tenantId }),
        countCompanionsByReservation({ executor: database, reservationIds: [row.id] }),
      ]);
      const summary = buildMyReservationSummaryText({ row, occasions, address: place.address, companionsCount: companions.get(row.id) ?? 0 });
      return { context: passedCheck({
        [CONTEXT_KEY.MY_RESERVATION_KIND]: row.kind, [CONTEXT_KEY.MY_RESERVATION_IS_CONFIRMED]: LIVE_RESERVATION_STATUSES.some((status) => status === row.status), [CONTEXT_KEY.MY_RESERVATION_SUMMARY]: summary,
      }) };
    },
    // The guest area link: the claim link ties a reservation still without an account to whoever signs in; one already linked goes to the plain account page.
    [FLOW_ACTION.PREPARE_MY_COMPANIONS_LINK]: async ({ session, context }) => {
      const row = await findActiveReservation({ services, tenantId: session.companyId, phone: session.whatsappNumber, code: readText(context, CONTEXT_KEY.MY_RESERVATION_CODE) });
      if (!row) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      const url = row.guestAccountId === null
        ? reservationClaimsService.buildLink(await reservationClaimsService.issue({ tenantId: session.companyId, reservationId: row.id }))
        : `${services.siteUrl}${CLAIM_PAGE_PATH}`;
      return { context: passedCheck({ [CONTEXT_KEY.MY_RESERVATION_ACCOUNT_URL]: url }) };
    },
    // Hands the stay to the restaurant order flow: the days of the stay, the name and the people are already known.
    [FLOW_ACTION.PREPARE_STAY_ORDER]: async ({ session, context }) => {
      const tenantId = session.companyId;
      const row = await findActiveReservation({ services, tenantId, phone: session.whatsappNumber, code: readText(context, CONTEXT_KEY.MY_RESERVATION_CODE) });
      const timezone = await loadTimezone({ services, tenantId });
      if (!row || row.kind !== 'lodging' || !timezone) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      const today = readLocalClock({ now: services.now(), timezone }).date;
      const lastDay = row.checkOut ?? row.checkIn;
      const days: string[] = [];
      for (let isoDate = row.checkIn > today ? row.checkIn : today; isoDate <= lastDay && days.length < MAXIMUM_STAY_DAYS; isoDate = addDaysToIso({ isoDate, days: 1 })) days.push(isoDate);
      return { context: passedCheck({
        [CONTEXT_KEY.ORDER_STAY_PRESET]: true, [CONTEXT_KEY.ORDER_STAY_DAYS]: days, [CONTEXT_KEY.ORDER_RESERVATION_ID]: row.id,
        [CONTEXT_KEY.ORDER_CUSTOMER_NAME]: row.guestName, [CONTEXT_KEY.PEOPLE]: row.guests,
      }) };
    },
  };
}
