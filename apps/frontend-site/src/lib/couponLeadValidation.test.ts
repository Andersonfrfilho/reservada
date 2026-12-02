// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { validateCouponLead } from './couponLeadValidation';

const VALID = { name: '', phone: '(00) 99999-0000', email: 'pessoa@exemplo.test', acceptsPrivacy: true };

describe('validateCouponLead', () => {
  test('the name is optional, phone and e-mail are not', () => {
    expect(validateCouponLead(VALID)).toEqual({});
    expect(validateCouponLead({ ...VALID, phone: '(00) 9999' }).phone).toBeDefined();
    expect(validateCouponLead({ ...VALID, email: 'sem-arroba' }).email).toBeDefined();
    expect(validateCouponLead({ ...VALID, name: 'A' }).name).toBeDefined();
  });

  test('without the LGPD consent nothing is sent', () => {
    expect(validateCouponLead({ ...VALID, acceptsPrivacy: false }).acceptsPrivacy).toBeDefined();
  });
});
