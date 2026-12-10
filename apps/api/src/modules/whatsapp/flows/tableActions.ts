// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import { tenants } from '@/infra/database/schema';
import { checkTableSlot, isPublicTableBookingEnabled, listOpenWindows, listTablePeriods } from '@/modules/reservations/tableBookingHours';
import { parseClockTime, readLocalClock, WEEKDAY_NAMES, addDaysToIso, weekdayOf } from '@/shared/time/dates';

import type { BotFlowServices, ChoiceProviders, FlowActions } from './botFlow.types';
import { CHOICE_PROVIDER, CONTEXT_KEY, FLOW_ACTION, PARTY_CONTEXT } from './botFlows.constant';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { isReservationOnAccount } from '@/modules/guests/existingGuestAccount';
import { readGuestEmail } from './emailActions';
import { partyOfContext } from './partyActions';
import { loadOccasions } from './dateActions';
import { failedCheck, listRow, pageOf, passedCheck, readNumber, readText } from './flowContext';
import { loadTenantPlace } from './locationActions';
import { contactPhoneOf } from './contactPhoneActions';
import { buildTableSummaryText } from './summaryBuilders';

const MAXIMUM_OFFERED_DAYS = 9;
function describePeriods(periods: readonly { readonly label: string; readonly times: readonly string[] }[]): string {
  return periods.map((period) => `*${period.label}*: ${period.times.join(' · ')}`).join('\n');
}

const TABLE_TABLE_KEYS = [CONTEXT_KEY.TABLE_DATE, CONTEXT_KEY.TABLE_TIME, CONTEXT_KEY.TABLE_PEOPLE, CONTEXT_KEY.TABLE_ADULTS, CONTEXT_KEY.TABLE_CHILDREN, CONTEXT_KEY.TABLE_CHILDREN_AGES, CONTEXT_KEY.TABLE_CHILDREN_AGES_TEXT, CONTEXT_KEY.TABLE_CODE, CONTEXT_KEY.TABLE_ERROR];

export function readDays(context: Readonly<Record<string, unknown>>, key: string = CONTEXT_KEY.TABLE_STAY_DAYS): string[] {
  const value = context[key];
  return Array.isArray(value) ? value.filter((day): day is string => typeof day === 'string') : [];
}

export function dayTitle(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${WEEKDAY_NAMES[weekdayOf(isoDate)]} ${day}/${month}`;
}

export function createTableProviders(): ChoiceProviders {
  return {
    [CHOICE_PROVIDER.TABLE_DAYS]: async ({ context, page, pageSize }) => pageOf({
      options: readDays(context).map((day) => listRow({ id: day, title: `🍽️ ${dayTitle(day)}` })), page, pageSize,
    }),
  };
}

export function createTableActions(services: BotFlowServices): FlowActions {
  const { database, reservationsService, reservationClaimsService, botTexts } = services;
  const loadTenant = async (tenantId: string) => {
    const [tenant] = await database.select().from(tenants).where(eq(tenants.id, tenantId));
    return tenant;
  };
  return {
    // Offered once per conversation, right after a lodging request: only the stay days (today on) in which the restaurant opens.
    [FLOW_ACTION.CHECK_TABLE_OFFER]: async ({ session, context }) => {
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const checkOut = readText(context, CONTEXT_KEY.CHECK_OUT);
      const tenant = await loadTenant(session.companyId);
      if (!tenant || !isPublicTableBookingEnabled(tenant.siteSettings)) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      if (context[CONTEXT_KEY.TABLE_OFFERED] === true || context[CONTEXT_KEY.RESERVATION_KIND] !== 'lodging' || !checkIn || !checkOut || !tenant) {
        return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      }
      const today = readLocalClock({ now: services.now(), timezone: tenant.timezone }).date;
      const stayDays: string[] = [];
      for (let isoDate = checkIn; isoDate <= checkOut && stayDays.length < MAXIMUM_OFFERED_DAYS; isoDate = addDaysToIso({ isoDate, days: 1 })) stayDays.push(isoDate);
      const openDays = stayDays.filter((isoDate) => {
        if (isoDate < today) return false;
        const windows = listOpenWindows({ businessHours: tenant.businessHours, exceptions: tenant.businessExceptions, date: isoDate });
        return windows === undefined || windows.length > 0;
      });
      if (openDays.length === 0) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: true, [CONTEXT_KEY.TABLE_OFFERED]: true, [CONTEXT_KEY.TABLE_STAY_DAYS]: openDays } };
    },
    // After a lodging request: the menu line, only for a company that has dishes to show.
    [FLOW_ACTION.CHECK_MEALS_OFFER]: async ({ session, context }) => {
      if (context[CONTEXT_KEY.RESERVATION_KIND] !== 'lodging') return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      const dishes = await services.menuItemsService.list({ tenantId: session.companyId, onlyAvailable: true });
      return { context: { [CONTEXT_KEY.CHECK_PASSED]: dishes.length > 0 } };
    },
    [FLOW_ACTION.START_TABLE_BOOKING]: async () => ({
      context: { ...Object.fromEntries(TABLE_TABLE_KEYS.map((key) => [key, null])), [CONTEXT_KEY.INVALID_COUNT]: 0 },
    }),
    // The hour (typed, or the one already stored after a change of day) must fall inside the restaurant hours of that day.
    [FLOW_ACTION.CHECK_TABLE_TIME]: async ({ session, context }) => {
      const time = parseClockTime(readText(context, CONTEXT_KEY.TABLE_TIME) ?? '');
      const date = readText(context, CONTEXT_KEY.TABLE_DATE);
      const tenant = await loadTenant(session.companyId);
      const slot = time && date && tenant
        ? checkTableSlot({ businessHours: tenant.businessHours, exceptions: tenant.businessExceptions, tableSlots: tenant.siteSettings.tableBooking?.slots, date, time })
        : 'outside-hours';
      if (time && slot === 'ok') return { context: passedCheck({ [CONTEXT_KEY.TABLE_TIME]: time }) };
      const base = await botTexts.renderBotText({ tenantId: session.companyId, key: time ? 'table_time_closed' : 'invalid_time' });
      const periods = date && tenant ? listTablePeriods({ businessHours: tenant.businessHours, exceptions: tenant.businessExceptions, tableSlots: tenant.siteSettings.tableBooking?.slots, date }) : undefined;
      const message = periods && periods.length > 0 ? `${base}\n\n${describePeriods(periods)}` : base;
      return { context: { ...failedCheck(context), [CONTEXT_KEY.TABLE_TIME]: null, [CONTEXT_KEY.TABLE_ERROR]: message } };
    },
    // With configured periods, the guest sees the times of that day before typing one.
    [FLOW_ACTION.BUILD_TABLE_TIMES_HINT]: async ({ session, context }) => {
      const date = readText(context, CONTEXT_KEY.TABLE_DATE);
      const tenant = await loadTenant(session.companyId);
      const periods = date && tenant ? listTablePeriods({ businessHours: tenant.businessHours, exceptions: tenant.businessExceptions, tableSlots: tenant.siteSettings.tableBooking?.slots, date }) : undefined;
      if (!periods || periods.length === 0) return { context: { [CONTEXT_KEY.CHECK_PASSED]: false } };
      return { context: passedCheck({ [CONTEXT_KEY.TABLE_TIMES_HINT]: `Horários desse dia 🕐\n${describePeriods(periods)}` }) };
    },
    // The name is never asked again once the conversation knows it (earlier request or contact).
    [FLOW_ACTION.RESOLVE_TABLE_NAME]: async ({ session, context }) => {
      if (readText(context, CONTEXT_KEY.GUEST_NAME)) return { context: { [CONTEXT_KEY.CHECK_PASSED]: true } };
      const name = await services.contactsRepository.findName({ executor: database, tenantId: session.companyId, phone: session.whatsappNumber });
      return { context: name ? passedCheck({ [CONTEXT_KEY.GUEST_NAME]: name }) : { [CONTEXT_KEY.CHECK_PASSED]: false } };
    },
    [FLOW_ACTION.BUILD_TABLE_SUMMARY]: async ({ session, context }) => {
      const date = readText(context, CONTEXT_KEY.TABLE_DATE);
      const [occasions, place] = await Promise.all([
        loadOccasions({ services, tenantId: session.companyId, isoDates: date ? [date] : [] }), loadTenantPlace({ services, tenantId: session.companyId }),
      ]);
      return { context: { [CONTEXT_KEY.RESERVATION_RECEIPT]: buildTableSummaryText({ context, occasions, address: place.address }) } };
    },
    // Same `restaurant` reservation the site's table booking creates (siteBookings.service.ts).
    [FLOW_ACTION.CREATE_TABLE_BOOKING]: async ({ node, session, context }) => {
      const date = readText(context, CONTEXT_KEY.TABLE_DATE);
      const time = readText(context, CONTEXT_KEY.TABLE_TIME);
      const people = readNumber(context, CONTEXT_KEY.TABLE_PEOPLE);
      const guestName = readText(context, CONTEXT_KEY.GUEST_NAME);
      if (!date || !time || !people || !guestName) return { next: String(node.actionParams?.['whenIncomplete'] ?? '') };
      const reservation = await reservationsService.create({
        tenantId: session.companyId, channel: 'whatsapp', locale: currentBotLocale(),
        input: { kind: 'restaurant', packageId: null, guestName, guestPhone: `+${contactPhoneOf({ whatsappNumber: session.whatsappNumber, context })}`, guestEmail: readGuestEmail(context), checkIn: date, checkOut: null, guests: people, reservedTime: time, notes: '', ...partyOfContext({ context, keys: PARTY_CONTEXT.TABLE }) },
      });
      const isLinked = await isReservationOnAccount({ executor: database, reservationId: reservation.id });
      const claimUrl = isLinked ? reservationClaimsService.buildAccountPageLink() : reservationClaimsService.buildLink(await reservationClaimsService.issue({ tenantId: session.companyId, reservationId: reservation.id }));
      return { context: { [CONTEXT_KEY.TABLE_CODE]: reservation.code, [CONTEXT_KEY.RESERVATION_CLAIM_URL]: claimUrl, [CONTEXT_KEY.ACCOUNT_LINKED]: isLinked } };
    },
  };
}
