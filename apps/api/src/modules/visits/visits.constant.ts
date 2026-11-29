// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const VISIT_STATUS = { PENDING: 'pending', CONFIRMED: 'confirmed', DECLINED: 'declined' } as const;
export type VisitStatus = (typeof VISIT_STATUS)[keyof typeof VISIT_STATUS];
export const VISIT_STATUSES = [VISIT_STATUS.PENDING, VISIT_STATUS.CONFIRMED, VISIT_STATUS.DECLINED] as const;

export const VISIT_OCCASION = { WEDDING: 'wedding', BIRTHDAY: 'birthday', PARTY: 'party', CORPORATE: 'corporate', OTHER: 'other' } as const;
export type VisitOccasion = (typeof VISIT_OCCASION)[keyof typeof VISIT_OCCASION];
export const VISIT_OCCASIONS = [VISIT_OCCASION.WEDDING, VISIT_OCCASION.BIRTHDAY, VISIT_OCCASION.PARTY, VISIT_OCCASION.CORPORATE, VISIT_OCCASION.OTHER] as const;
export const VISIT_OCCASION_LABEL: Readonly<Record<VisitOccasion, string>> = {
  wedding: 'Casamento', birthday: 'Aniversário', party: 'Festa', corporate: 'Confraternização', other: 'Outro',
};

export const VISIT_CODE_PREFIX = 'VIS';
