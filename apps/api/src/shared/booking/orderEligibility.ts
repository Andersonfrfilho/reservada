// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure: who may order a product (dish, drink, add-on). Stored on the product as attributes.orderEligibility { minimumAge, audience }.
import { checkMinimumAge } from './birthday';

export const ORDER_AUDIENCE = { EVERYONE: 'everyone', STAYING_GUESTS: 'staying_guests' } as const;
export type OrderAudience = (typeof ORDER_AUDIENCE)[keyof typeof ORDER_AUDIENCE];

export type OrderEligibility = { readonly minimumAge: number | undefined; readonly audience: OrderAudience };

export const NO_ORDER_RESTRICTION: OrderEligibility = { minimumAge: undefined, audience: ORDER_AUDIENCE.EVERYONE };

const MAXIMUM_MINIMUM_AGE = 21;

function readAge(value: unknown): number | undefined {
  const age = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof age === 'number' && Number.isInteger(age) && age > 0 && age <= MAXIMUM_MINIMUM_AGE ? age : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// The nested `orderEligibility` object (SDK shape) wins; flat `minimumAge`/`audience` keys (the generic attributes editor) are accepted too.
export function readOrderEligibility(attributes: unknown): OrderEligibility {
  if (!isRecord(attributes)) return NO_ORDER_RESTRICTION;
  const source = isRecord(attributes['orderEligibility']) ? attributes['orderEligibility'] : attributes;
  const audience = source['audience'] === ORDER_AUDIENCE.STAYING_GUESTS ? ORDER_AUDIENCE.STAYING_GUESTS : ORDER_AUDIENCE.EVERYONE;
  return { minimumAge: readAge(source['minimumAge']), audience };
}

export type OrderEligibilityResult = 'ok' | 'staying-guests-only' | 'birth-date-missing' | 'too-young';

export function evaluateOrderEligibility(params: {
  readonly eligibility: OrderEligibility; readonly birthDate: string | null | undefined; readonly onDate: string; readonly hasActiveStay: boolean;
}): OrderEligibilityResult {
  const { eligibility } = params;
  if (eligibility.audience === ORDER_AUDIENCE.STAYING_GUESTS && !params.hasActiveStay) return 'staying-guests-only';
  const age = checkMinimumAge({ minimumAge: eligibility.minimumAge, birthDate: params.birthDate, onDate: params.onDate });
  return age === 'ok' ? 'ok' : age;
}

// "Só para maiores de 18", "Só para hóspedes", both joined; undefined when nobody is restricted.
export function describeOrderEligibility(eligibility: OrderEligibility): string | undefined {
  const parts = [
    ...(eligibility.minimumAge === undefined ? [] : [`Só para maiores de ${eligibility.minimumAge}`]),
    ...(eligibility.audience === ORDER_AUDIENCE.STAYING_GUESTS ? ['Só para hóspedes'] : []),
  ];
  return parts.length === 0 ? undefined : parts.join(' · ');
}

// Back to the attribute shape; empty when nobody is restricted (the key is then omitted, as the SDK does).
export function toOrderEligibilityAttributes(eligibility: OrderEligibility): Readonly<Record<string, unknown>> {
  if (eligibility.minimumAge === undefined && eligibility.audience === ORDER_AUDIENCE.EVERYONE) return {};
  return { orderEligibility: { ...(eligibility.minimumAge === undefined ? {} : { minimumAge: eligibility.minimumAge }), audience: eligibility.audience } };
}
