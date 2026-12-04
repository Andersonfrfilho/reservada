// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { diffStatuses } from './guestLiveChanges';

describe('diffStatuses', () => {
  test('the first read and new items are not changes; a status that moved is', () => {
    expect(diffStatuses({ kind: 'reservation', before: undefined, after: [{ code: 'RES-A', status: 'confirmed' }] })).toEqual([]);
    const before = [{ code: 'RES-A', status: 'awaiting_payment' }, { code: 'RES-B', status: 'pending' }];
    const after = [{ code: 'RES-A', status: 'confirmed' }, { code: 'RES-B', status: 'pending' }, { code: 'RES-C', status: 'pending' }];
    expect(diffStatuses({ kind: 'reservation', before, after })).toEqual([{ kind: 'reservation', code: 'RES-A', status: 'confirmed' }]);
  });
});
