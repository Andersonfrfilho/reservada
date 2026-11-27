// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { canAskAboutPet, describeProfileMatch, hasAutomaticProfiles, matchProfile, maximumGuestsOf, profileGuestLimit } from '@/shared/booking/packageBookingRules';

const { pricing } = parsePackageDetails({
  pricing: {
    mode: 'profile',
    profiles: [
      { key: 'casal', label: 'Casal', priceCents: 210_000, match: { adults: { min: 2, max: 2 }, children: { min: 0, max: 0 } } },
      { key: 'casal-pet', label: 'Casal com pet', priceCents: 225_000, match: { adults: { min: 2, max: 2 }, children: { min: 0, max: 0 }, requiresPet: true } },
      { key: 'casal-criancas', label: 'Casal + até 2 crianças', priceCents: 245_000, match: { adults: { min: 2, max: 2 }, children: { min: 1, max: 2 } } },
      { key: 'casal-1', label: 'Casal + 1 adulto', priceCents: 255_000, match: { adults: { min: 3, max: 3 }, children: { min: 0, max: 0 } } },
      { key: 'casal-2', label: 'Casal + 2 adultos', priceCents: 265_000, match: { adults: { min: 4, max: 4 }, children: { min: 0, max: 0 } } },
    ],
  },
});

const keyOf = (adults: number, children: number, hasPet = false): string | undefined => matchProfile({ pricing, party: { adults, children, hasPet } })?.key;

describe('pricing profiles matched by party composition', () => {
  test('every composition picks its profile', () => {
    expect(hasAutomaticProfiles(pricing)).toBe(true);
    expect(keyOf(2, 0)).toBe('casal');
    expect(keyOf(2, 1)).toBe('casal-criancas');
    expect(keyOf(2, 2)).toBe('casal-criancas');
    expect(keyOf(3, 0)).toBe('casal-1');
    expect(keyOf(4, 0)).toBe('casal-2');
  });

  test('a pet only changes the profile of a party that has a pet profile', () => {
    expect(keyOf(2, 0, true)).toBe('casal-pet');
    expect(canAskAboutPet({ pricing, party: { adults: 2, children: 0 } })).toBe(true);
    expect(canAskAboutPet({ pricing, party: { adults: 3, children: 0 } })).toBe(false);
    expect(keyOf(3, 0, true)).toBe('casal-1');
    expect(keyOf(2, 1, true)).toBe('casal-criancas');
  });

  test('a composition no profile takes matches nothing', () => {
    expect(keyOf(1, 0)).toBeUndefined();
    expect(keyOf(2, 3)).toBeUndefined();
    expect(keyOf(3, 1)).toBeUndefined();
    expect(keyOf(5, 0)).toBeUndefined();
  });

  test('profiles without match rules stay manual and add no limit', () => {
    const manual = parsePackageDetails({ pricing: { mode: 'profile', profiles: [{ key: 'casal', label: 'Casal', priceCents: 1 }] } }).pricing;
    expect(hasAutomaticProfiles(manual)).toBe(false);
    expect(matchProfile({ pricing: manual, party: { adults: 2, children: 0 } })).toBeUndefined();
    expect(profileGuestLimit(manual)).toBeUndefined();
  });

  test('the guest limit comes from the profiles, below an explicit rule', () => {
    expect(profileGuestLimit(pricing)).toBe(4);
    expect(maximumGuestsOf({ rules: parsePackageDetails({}).booking, capacityLimit: 10, pricing })).toBe(4);
    expect(maximumGuestsOf({ rules: parsePackageDetails({ booking: { maxGuests: 3 } }).booking, capacityLimit: 10, pricing })).toBe(3);
  });

  test('the rules read in plain words', () => {
    expect(describeProfileMatch({ adults: { min: 2, max: 2 }, children: { min: 1, max: 2 } })).toBe('2 adultos · 1–2 crianças');
    expect(describeProfileMatch({ adults: { min: 2, max: 2 }, children: { min: 0, max: 0 }, requiresPet: true })).toBe('2 adultos · sem crianças · com pet');
  });

  test('a match with no rule is dropped and mixed profiles are refused', () => {
    const empty = parsePackageDetails({ pricing: { mode: 'profile', profiles: [{ key: 'a', label: 'A', priceCents: 1, match: {} }] } });
    expect(empty.pricing.profiles[0]?.match).toBeUndefined();
    const mixed = { pricing: { mode: 'profile', profiles: [{ key: 'a', label: 'A', priceCents: 1, match: { adults: { min: 1, max: 2 } } }, { key: 'b', label: 'B', priceCents: 2 }] } };
    expect(() => parsePackageDetails(mixed)).toThrow();
    const inverted = { pricing: { mode: 'profile', profiles: [{ key: 'a', label: 'A', priceCents: 1, match: { adults: { min: 3, max: 2 } } }] } };
    expect(() => parsePackageDetails(inverted)).toThrow();
  });
});
