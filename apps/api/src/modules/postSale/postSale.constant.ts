// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The post-sale touch points of a confirmed stay, each timed from the check-in or the check-out (company time zone).
export const POST_SALE_MILESTONE = {
  BEFORE_CHECK_IN: 'before_check_in',
  WELCOME: 'welcome',
  FAREWELL: 'farewell',
  REVIEW: 'review',
  RETURN_COUPON: 'return_coupon',
} as const;
export type PostSaleMilestone = (typeof POST_SALE_MILESTONE)[keyof typeof POST_SALE_MILESTONE];
export const POST_SALE_MILESTONES: readonly PostSaleMilestone[] = Object.values(POST_SALE_MILESTONE);

export type MilestoneAnchor = 'check_in' | 'check_out';

// Where each milestone hangs and its default offset (days, negative = before) and local time.
export const MILESTONE_ANCHOR: Readonly<Record<PostSaleMilestone, MilestoneAnchor>> = {
  before_check_in: 'check_in', welcome: 'check_in', farewell: 'check_out', review: 'check_out', return_coupon: 'check_out',
};

export type MilestoneSettings = { readonly isEnabled: boolean; readonly dayOffset: number; readonly time: string };

export const DEFAULT_MILESTONE_SETTINGS: Readonly<Record<PostSaleMilestone, MilestoneSettings>> = {
  before_check_in: { isEnabled: true, dayOffset: -2, time: '10:00' },
  welcome: { isEnabled: true, dayOffset: 0, time: '16:00' },
  farewell: { isEnabled: true, dayOffset: 0, time: '11:00' },
  review: { isEnabled: true, dayOffset: 1, time: '10:00' },
  return_coupon: { isEnabled: false, dayOffset: 30, time: '10:00' },
};

export const POST_SALE_MESSAGE_STATUS = { SCHEDULED: 'scheduled', SENT: 'sent', SKIPPED: 'skipped', FAILED: 'failed' } as const;
export type PostSaleMessageStatus = (typeof POST_SALE_MESSAGE_STATUS)[keyof typeof POST_SALE_MESSAGE_STATUS];

// Why a milestone did not go out, in the team's words (shown in the panel).
export const SKIP_REASON = {
  NOT_CONFIRMED: 'A reserva não está confirmada',
  DATES_CHANGED: 'As datas mudaram; vale o novo agendamento',
  OPTED_OUT: 'O hóspede pediu para não receber mais',
  DISABLED: 'Marco desligado',
  NO_REVIEW_LINK: 'Sem link de avaliação em Empresa > Reservas',
  NO_COUPON: 'Sem cupom de volta configurado',
  OFF: 'Pós-venda desligado',
} as const;

// A line sends one message at a time with this gap, so the chip does not look like a broadcast.
export const POST_SALE_SEND_GAP_MS = 30_000;
