// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const FIRST_NUMBER = /\d+/;

// The package capacity is free text edited in the panel ("até 60 convidados"); its first number is the limit.
export function parseGuestLimit(capacity: string): number | undefined {
  const found = FIRST_NUMBER.exec(capacity);
  return found ? Number(found[0]) : undefined;
}

// The explicit rule of the package (spec 006) wins over the number read from the capacity text.
export function guestLimitOfPackage(item: { readonly capacity: string; readonly details: { readonly booking: { readonly maxGuests: number | null } } }): number | undefined {
  return item.details.booking.maxGuests ?? parseGuestLimit(item.capacity);
}
