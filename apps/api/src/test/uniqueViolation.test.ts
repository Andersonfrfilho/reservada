// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { isUniqueViolationOf } from '@/shared/text/publicCode';

const EMAIL_CONSTRAINT = 'guest_accounts_tenant_email_unique';

describe('isUniqueViolationOf', () => {
  test('matches the constraint on the error or on its cause (Drizzle wraps the driver error)', () => {
    expect(isUniqueViolationOf({ code: '23505', constraint_name: EMAIL_CONSTRAINT }, EMAIL_CONSTRAINT)).toBe(true);
    expect(isUniqueViolationOf({ cause: { code: '23505', constraint_name: EMAIL_CONSTRAINT } }, EMAIL_CONSTRAINT)).toBe(true);
  });

  test('rejects another unique constraint, another error code and non-errors', () => {
    expect(isUniqueViolationOf({ code: '23505', constraint_name: 'guest_accounts_tenant_phone_cpf_unique' }, EMAIL_CONSTRAINT)).toBe(false);
    expect(isUniqueViolationOf({ code: '23505' }, EMAIL_CONSTRAINT)).toBe(false);
    expect(isUniqueViolationOf({ code: '23503', constraint_name: EMAIL_CONSTRAINT }, EMAIL_CONSTRAINT)).toBe(false);
    expect(isUniqueViolationOf(undefined, EMAIL_CONSTRAINT)).toBe(false);
  });
});
