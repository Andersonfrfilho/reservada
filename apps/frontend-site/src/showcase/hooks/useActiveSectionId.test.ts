// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { pickActiveSectionId } from './useActiveSectionId';

describe('pickActiveSectionId', () => {
  test('nothing active above the first section', () => {
    expect(pickActiveSectionId([{ id: 'hospedagem', top: 600 }])).toBeUndefined();
  });
  test('the last section already under the header wins', () => {
    expect(pickActiveSectionId([{ id: 'hospedagem', top: -900 }, { id: 'eventos', top: 80 }, { id: 'restaurante', top: 700 }])).toBe('eventos');
  });
});
