// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { pricingSchema } from '@/modules/catalog/packageDetails.schema';
import {
  BLOCKED_DATE_MODE, BLOCKED_DATE_MODES, DAY_OFF_BLOCKS, MAXIMUM_CAMPAIGN_LINE, MAXIMUM_STAY_NIGHTS, MAXIMUM_STAY_NOTICE, MAXIMUM_STAY_RULE_NAME,
} from '@/shared/booking/stayRules.types';
import { addDaysToIso, isValidIsoDate } from '@/shared/time/dates';

// The longest range a season or a blocked date may cover (a typo of a year must not close the calendar for a decade).
const MAXIMUM_RANGE_DAYS = 400;
const MAXIMUM_PACKAGES = 100;

export const STAY_RULE_KIND = { SEASON: 'seasons', DAY_OFF: 'days-off', BLOCKED_DATE: 'blocked-dates' } as const;
export type StayRuleKind = (typeof STAY_RULE_KIND)[keyof typeof STAY_RULE_KIND];
export const STAY_RULE_KINDS = [STAY_RULE_KIND.SEASON, STAY_RULE_KIND.DAY_OFF, STAY_RULE_KIND.BLOCKED_DATE] as const;

const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');
const weekday = z.number().int().min(0).max(6);
const weekdays = z.array(weekday).max(7).transform((values) => [...new Set(values)].sort((left, right) => left - right));
const nightCount = z.number().int().min(1).max(MAXIMUM_STAY_NIGHTS).nullable().default(null);
const label = z.string().trim().min(2, 'Dê um nome').max(MAXIMUM_STAY_RULE_NAME);

function isRangeValid(range: { readonly startsOn: string; readonly endsOn: string }): boolean {
  return range.endsOn >= range.startsOn && range.endsOn <= addDaysToIso({ isoDate: range.startsOn, days: MAXIMUM_RANGE_DAYS });
}
const RANGE_MESSAGE = { message: 'O fim precisa ser no mesmo dia ou depois do início (até 13 meses)', path: ['endsOn'] };
const LENGTH_MESSAGE = { message: 'Escolha o dia fixo de saída ou a duração fixa, não os dois', path: ['nights'] };

export const stayRuleShapeSchema = z.object({
  startWeekdays: weekdays.default([]),
  endWeekday: weekday.nullable().default(null),
  nights: nightCount,
  minNights: nightCount,
}).refine((shape) => shape.endWeekday === null || shape.nights === null, LENGTH_MESSAGE);

export const seasonBodySchema = z.object({
  name: label,
  startsOn: isoDate,
  endsOn: isoDate,
  packageIds: z.array(z.string().uuid()).max(MAXIMUM_PACKAGES).default([]),
  startWeekdays: weekdays.default([]),
  endWeekday: weekday.nullable().default(null),
  nights: nightCount,
  minNights: nightCount,
  pricing: pricingSchema.nullable().default(null),
  notice: z.string().trim().max(MAXIMUM_STAY_NOTICE).default(''),
  campaignLine: z.string().trim().max(MAXIMUM_CAMPAIGN_LINE).default(''),
  isActive: z.boolean().default(true),
}).refine(isRangeValid, RANGE_MESSAGE).refine((season) => season.endWeekday === null || season.nights === null, LENGTH_MESSAGE);
export type SeasonBody = z.output<typeof seasonBodySchema>;

export const dayOffBodySchema = z.object({
  label,
  weekdays: weekdays.refine((values) => values.length > 0, 'Marque ao menos um dia'),
  blocks: z.enum(DAY_OFF_BLOCKS),
});
export type DayOffBody = z.output<typeof dayOffBodySchema>;

export const blockedDateBodySchema = z.object({
  label,
  startsOn: isoDate,
  endsOn: isoDate,
  mode: z.enum(BLOCKED_DATE_MODES),
  packageIds: z.array(z.string().uuid()).max(MAXIMUM_PACKAGES).default([]),
  rule: stayRuleShapeSchema.nullable().default(null),
}).refine(isRangeValid, RANGE_MESSAGE)
  .refine((blocked) => blocked.mode !== BLOCKED_DATE_MODE.SPECIAL || blocked.rule !== null, { message: 'Diga qual é a regra especial dessas datas', path: ['rule'] })
  .transform((blocked) => (blocked.mode === BLOCKED_DATE_MODE.CLOSED ? { ...blocked, rule: null } : blocked));
export type BlockedDateBody = z.output<typeof blockedDateBodySchema>;

export const STAY_RULE_BODY_SCHEMA = {
  [STAY_RULE_KIND.SEASON]: seasonBodySchema,
  [STAY_RULE_KIND.DAY_OFF]: dayOffBodySchema,
  [STAY_RULE_KIND.BLOCKED_DATE]: blockedDateBodySchema,
} as const;

export type StayRuleBody =
  | { readonly kind: typeof STAY_RULE_KIND.SEASON; readonly body: SeasonBody }
  | { readonly kind: typeof STAY_RULE_KIND.DAY_OFF; readonly body: DayOffBody }
  | { readonly kind: typeof STAY_RULE_KIND.BLOCKED_DATE; readonly body: BlockedDateBody };

// Route body: the kind in the path picks the schema; `ruleId` (when editing) lets the conflict check replace that rule.
export function parseStayRuleBody(params: { readonly kind: StayRuleKind; readonly value: unknown }): StayRuleBody {
  if (params.kind === STAY_RULE_KIND.SEASON) return { kind: params.kind, body: seasonBodySchema.parse(params.value) };
  if (params.kind === STAY_RULE_KIND.DAY_OFF) return { kind: params.kind, body: dayOffBodySchema.parse(params.value) };
  return { kind: params.kind, body: blockedDateBodySchema.parse(params.value) };
}
