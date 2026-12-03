// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDaysToIso } from '@/shared/time/dates';

import { LIVE_RESERVATION_STATUSES, type ReservationRow } from './reservation.types';

export const GUEST_RESCHEDULE_KINDS: readonly string[] = ['lodging', 'restaurant'];
const GUEST_RESCHEDULE_STATUSES: readonly string[] = ['pending', ...LIVE_RESERVATION_STATUSES];

export type RescheduleBlockReason = 'status' | 'price_fixed' | 'kind' | 'limit' | 'too_late';

export type RescheduleState = {
  readonly isAllowed: boolean;
  readonly reason: RescheduleBlockReason | undefined;
  readonly changesUsed: number;
  readonly maximumChanges: number;
  readonly minimumDays: number;
  // Last day the guest can still move the dates (check-in minus the minimum days).
  readonly lastChangeDate: string;
};

export type RescheduleSettings = { readonly minimumDays: number; readonly maximumChanges: number };

// Pure: `today` is the tenant's local date. Order matters: the most structural reason wins.
export function evaluateReschedule(params: { readonly row: ReservationRow; readonly settings: RescheduleSettings; readonly today: string }): RescheduleState {
  const { row, settings, today } = params;
  const lastChangeDate = addDaysToIso({ isoDate: row.checkIn, days: -settings.minimumDays });
  const reason = findBlockReason({ row, settings, today, lastChangeDate });
  return {
    isAllowed: reason === undefined, reason, changesUsed: row.guestRescheduleCount,
    maximumChanges: settings.maximumChanges, minimumDays: settings.minimumDays, lastChangeDate,
  };
}

function findBlockReason(params: { readonly row: ReservationRow; readonly settings: RescheduleSettings; readonly today: string; readonly lastChangeDate: string }): RescheduleBlockReason | undefined {
  const { row, settings } = params;
  if (row.requestType !== 'reservation' || !GUEST_RESCHEDULE_STATUSES.includes(row.status)) return 'status';
  // A price already fixed (hold or confirmed from a hold) cannot move with the dates on the guest's own: the team re-prices it.
  if (row.listPriceCents !== null || row.offerCampaignId !== null) return 'price_fixed';
  if (!GUEST_RESCHEDULE_KINDS.includes(row.kind)) return 'kind';
  if (row.guestRescheduleCount >= settings.maximumChanges) return 'limit';
  if (params.today > params.lastChangeDate) return 'too_late';
  return undefined;
}
