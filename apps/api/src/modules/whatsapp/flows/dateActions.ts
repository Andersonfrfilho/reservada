// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import { tenants } from '@/infra/database/schema';
import type { BotTextKey } from '@/modules/bot/shared/botTexts.constant';
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import type { BookingSeason } from '@/shared/booking/stayRules.types';
import { formatIsoDateBr, weekdayOf } from '@/shared/time/dates';
import { daysBetweenIso, occasionOf, type CommemorativeDate, type DateOccasion } from '@/shared/time/holidays';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { countedWord, weekdayName } from '@/shared/i18n/botWords';

import type { BotFlowServices, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';
import { readText } from './flowContext';

const DATE_ROLE = { CHECK_IN: 'checkIn', CHECK_OUT: 'checkOut', EVENT: 'event', ORDER: 'order', TABLE: 'table' } as const;
type DateRole = (typeof DATE_ROLE)[keyof typeof DATE_ROLE];

const ROLE_TEXT: Readonly<Record<DateRole, BotTextKey>> = {
  checkIn: 'date_confirm_checkin', checkOut: 'date_confirm_checkout', event: 'date_confirm_event', order: 'date_confirm_order', table: 'date_confirm_table',
};
const SATURDAY = 6;
const SUNDAY = 0;

function weekdayLabel(isoDate: string): string {
  return weekdayName({ isoDate, locale: currentBotLocale() });
}

function onDateLabel(isoDate: string): string {
  const day = weekdayOf(isoDate);
  return `${day === SATURDAY || day === SUNDAY ? 'no' : 'na'} ${weekdayLabel(isoDate)}, ${formatIsoDateBr(isoDate)}`;
}

function shortLabel(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${weekdayName({ isoDate, locale: currentBotLocale(), style: 'short' })} ${day}/${month}`;
}

function parseCommemorativeDates(value: unknown): CommemorativeDate[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    const candidate = entry as { date?: unknown; name?: unknown };
    return typeof candidate.date === 'string' && typeof candidate.name === 'string' ? [{ date: candidate.date, name: candidate.name }] : [];
  });
}

// The season an arrival on `isoDate` falls in: the picked package's, or (no package yet) one that covers every lodging package.
async function seasonOfArrival(params: { readonly services: BotFlowServices; readonly tenantId: string; readonly isoDate: string; readonly packageId: string | undefined }): Promise<BookingSeason | undefined> {
  const calendar = await loadStayCalendar({ executor: params.services.database, tenantId: params.tenantId });
  return calendar.seasons.find((season) => season.isActive && season.notice !== '' && params.isoDate >= season.startsOn && params.isoDate <= season.endsOn
    && (params.packageId === undefined ? season.packageIds.length === 0 : season.packageIds.length === 0 || season.packageIds.includes(params.packageId)));
}

export function createDateActions(services: BotFlowServices): FlowActions {
  const { botTexts, database } = services;
  return {
    // Confirms a date the customer typed: weekday, holiday or commemorative date, and the nights of a stay.
    [FLOW_ACTION.DESCRIBE_DATE]: async ({ node, session, context }) => {
      const role = String(node.actionParams?.['role'] ?? DATE_ROLE.CHECK_IN) as DateRole;
      const contextKey = String(node.actionParams?.['contextKey'] ?? CONTEXT_KEY.CHECK_IN);
      const isoDate = readText(context, contextKey);
      if (!isoDate) return { context: { [CONTEXT_KEY.DATE_CONFIRMATION]: '' } };
      const tenantId = session.companyId;
      const [row] = await database.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, tenantId));
      const calendar = await services.holidayCalendars.calendarForRange({ tenantId, from: isoDate, to: isoDate });
      const occasion = occasionOf({ isoDate, calendar, commemorativeDates: parseCommemorativeDates((row?.siteSettings as { commemorativeDates?: unknown } | undefined)?.commemorativeDates) });
      const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
      const nights = role === DATE_ROLE.CHECK_OUT && checkIn ? daysBetweenIso({ from: checkIn, to: isoDate }) : 0;
      const pickedPackage = readText(context, CONTEXT_KEY.PACKAGE_ID);
      // The season notice explains the exception (arrive Wednesday, always leave on Sunday) right when the arrival is confirmed.
      const season = role === DATE_ROLE.CHECK_IN && context[CONTEXT_KEY.RESERVATION_KIND] !== 'event'
        ? await seasonOfArrival({ services, tenantId, isoDate, packageId: pickedPackage && pickedPackage !== 'none' ? pickedPackage : undefined }) : undefined;
      const lines = await Promise.all([
        botTexts.renderBotText({ tenantId, key: ROLE_TEXT[role], variables: { onDateLabel: onDateLabel(isoDate), dateLabel: `${weekdayLabel(isoDate)}, ${formatIsoDateBr(isoDate)}` } }),
        occasion.holiday ? botTexts.renderBotText({ tenantId, key: 'date_holiday', variables: { holidayName: occasion.holiday } }) : undefined,
        occasion.commemorative ? botTexts.renderBotText({ tenantId, key: 'date_commemorative', variables: { commemorativeName: occasion.commemorative } }) : undefined,
        nights > 0 && checkIn ? botTexts.renderBotText({ tenantId, key: 'date_stay_nights', variables: {
          nights: String(nights), nightsWord: countedWord({ locale: currentBotLocale(), noun: 'night', count: nights }), checkInShort: shortLabel(checkIn), checkOutShort: shortLabel(isoDate),
        } }) : undefined,
        season ? botTexts.renderBotText({ tenantId, key: 'date_season_notice', variables: { seasonName: season.name, seasonNotice: season.notice } }) : undefined,
      ]);
      return { context: { [CONTEXT_KEY.DATE_CONFIRMATION]: lines.filter((line): line is string => Boolean(line)).join('\n') } };
    },
  };
}

// Holidays and commemorative dates of the given days (the tenant's own dates included), for the summaries.
export async function loadOccasions(params: { readonly services: Pick<BotFlowServices, 'database' | 'holidayCalendars'>; readonly tenantId: string; readonly isoDates: readonly string[] }): Promise<Record<string, DateOccasion>> {
  const sorted = [...params.isoDates].sort();
  const [first, last] = [sorted[0], sorted[sorted.length - 1]];
  if (first === undefined || last === undefined) return {};
  const [[row], calendar] = await Promise.all([
    params.services.database.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, params.tenantId)),
    params.services.holidayCalendars.calendarForRange({ tenantId: params.tenantId, from: first, to: last }),
  ]);
  const commemorativeDates = parseCommemorativeDates((row?.siteSettings as { commemorativeDates?: unknown } | undefined)?.commemorativeDates);
  return Object.fromEntries(params.isoDates.map((isoDate) => [isoDate, occasionOf({ isoDate, calendar, commemorativeDates })]));
}
