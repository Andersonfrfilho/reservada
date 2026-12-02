// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BlockedDate, BookingSeason, StaffDayOff, StayCalendar, StayRuleShape } from '../../../api/src/shared/booking/stayRules.types';
import { request } from './http';

export type { BlockedDate, BookingSeason, StaffDayOff, StayCalendar, StayRuleShape };

export const STAY_RULE_KIND = { SEASON: 'seasons', DAY_OFF: 'days-off', BLOCKED_DATE: 'blocked-dates' } as const;
export type StayRuleKind = (typeof STAY_RULE_KIND)[keyof typeof STAY_RULE_KIND];

export type SeasonInput = Omit<BookingSeason, 'id'>;
export type DayOffInput = Omit<StaffDayOff, 'id'>;
export type BlockedDateInput = Omit<BlockedDate, 'id'>;
export type StayRuleInput = SeasonInput | DayOffInput | BlockedDateInput;

export type StayConflict = { reservationId: string; code: string; packageName: string; checkIn: string; checkOut: string | null; reason: string };
export type StayHistoryEntry = { id: string; actorName: string | null; createdAt: string; metadata: { change: string; kind: StayRuleKind; before: Record<string, unknown> | null; after: Record<string, unknown> | null } };
export type CalendarReservation = { id: string; code: string; kind: string; packageId: string | null; packageName: string | null; checkIn: string; checkOut: string | null };
export type StayTestResult = {
  packageName: string; date: string; isArrivalAllowed: boolean; refusal: string | null; seasonName: string | null; notice: string | null; specialLabel: string | null;
  startDays: string; checkOut: string | null; nights: number | null; minNights: number | null; estimatedPriceCents: number | null; holiday: string | null; botAnswer: string;
};

const BASE = '/stay-rules';

export function fetchStayCalendar(): Promise<StayCalendar> { return request(BASE); }
export type YearHoliday = { date: string; name: string };
export function fetchYearHolidays(year: number): Promise<YearHoliday[]> { return request(`${BASE}/holidays?year=${year}`); }
export function fetchStayHistory(): Promise<StayHistoryEntry[]> { return request(`${BASE}/history`); }
export function fetchCalendarReservations(year: number): Promise<CalendarReservation[]> { return request(`${BASE}/reservations?year=${year}`); }
export function testStayDate(params: { packageId: string; date: string }): Promise<StayTestResult> {
  return request(`${BASE}/test?packageId=${encodeURIComponent(params.packageId)}&date=${encodeURIComponent(params.date)}`);
}
export function checkStayConflicts(params: { kind: StayRuleKind; ruleId?: string | undefined; rule?: StayRuleInput; isRemoval?: boolean }): Promise<StayConflict[]> {
  return request(`${BASE}/${params.kind}/conflicts`, { method: 'POST', body: { ...(params.ruleId ? { ruleId: params.ruleId } : {}), ...(params.rule ? { rule: params.rule } : {}), isRemoval: params.isRemoval ?? false } });
}
export function saveStayRule(params: { kind: StayRuleKind; ruleId?: string | undefined; rule: StayRuleInput }): Promise<StayCalendar> {
  return params.ruleId
    ? request(`${BASE}/${params.kind}/${encodeURIComponent(params.ruleId)}`, { method: 'PUT', body: params.rule })
    : request(`${BASE}/${params.kind}`, { method: 'POST', body: params.rule });
}
export function deleteStayRule(params: { kind: StayRuleKind; ruleId: string }): Promise<StayCalendar> {
  return request(`${BASE}/${params.kind}/${encodeURIComponent(params.ruleId)}`, { method: 'DELETE' });
}
