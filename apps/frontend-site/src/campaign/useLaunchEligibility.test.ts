// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { pickIdentity } from './useLaunchEligibility';

describe('pickIdentity', () => {
  test('waits for a full phone or a plausible e-mail before asking the server', () => {
    expect(pickIdentity({ phone: '(11) 9888', email: '' })).toBeUndefined();
    expect(pickIdentity({ phone: '', email: 'ana@' })).toBeUndefined();
    expect(pickIdentity({ phone: '(11) 98888-7001', email: '' })).toEqual({ phone: '(11) 98888-7001' });
    expect(pickIdentity({ phone: '', email: ' ana@exemplo.test ' })).toEqual({ email: 'ana@exemplo.test' });
    expect(pickIdentity({ phone: '(11) 98888-7001', email: 'ana@exemplo.test' })).toEqual({ phone: '(11) 98888-7001', email: 'ana@exemplo.test' });
  });
});
