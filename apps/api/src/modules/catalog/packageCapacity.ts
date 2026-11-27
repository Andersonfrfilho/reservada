// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { maximumGuestsOf } from '@/shared/booking/packageBookingRules';
import type { PackageDetails } from '@/shared/booking/packageDetails.types';

const FIRST_NUMBER = /\d+/;

// The package capacity is free text edited in the panel ("até 60 convidados"); its first number is the limit.
export function parseGuestLimit(capacity: string): number | undefined {
  const found = FIRST_NUMBER.exec(capacity);
  return found ? Number(found[0]) : undefined;
}

// The explicit rule of the package (spec 006), then the party its profiles take, win over the number read from the capacity text.
export function guestLimitOfPackage(item: { readonly capacity: string; readonly details: PackageDetails }): number | undefined {
  return maximumGuestsOf({ rules: item.details.booking, capacityLimit: parseGuestLimit(item.capacity), pricing: item.details.pricing });
}
