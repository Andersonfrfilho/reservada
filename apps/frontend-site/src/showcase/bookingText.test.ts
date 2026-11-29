// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { BOOKING_TEXT_PT } from '../../../api/src/shared/booking/bookingText';
import ptStay from '../i18n/locales/pt-BR/stay.locale.json';
import { translateIn } from '../i18n/messages';

import { describeWeekdays } from '../../../api/src/shared/booking/packageBookingRules';

type Tree = { readonly [key: string]: string | Tree };

function readKey(tree: Tree, path: readonly string[]): string | undefined {
  let node: string | Tree | undefined = tree;
  for (const segment of path) node = typeof node === 'string' || node === undefined ? undefined : node[segment];
  return typeof node === 'string' ? node : undefined;
}

describe('booking rule sentences', () => {
  test('the site Portuguese file carries exactly the API default sentences', () => {
    for (const [key, text] of Object.entries(BOOKING_TEXT_PT)) expect(readKey(ptStay, key.split('.').slice(1))).toBe(text);
  });

  test('a visitor translator turns a weekday list into the visitor language', () => {
    const translate = (key: string, params?: Record<string, string | number | undefined>): string => translateIn({ locale: 'en', key, ...(params ? { params } : {}) });
    expect(describeWeekdays([5, 6, 0], translate)).toBe('Fri, Sat and Sun');
    expect(describeWeekdays([1, 2, 3, 4])).toBe('segunda a quinta');
  });
});
