// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { measurePassword } from './passwordStrength';

describe('measurePassword', () => {
  test('asks for the minimum before judging', () => {
    expect(measurePassword('').level).toBe('empty');
    expect(measurePassword('abc').label).toBe('Faltam 5 caracteres');
  });

  test('one kind of character stays weak, two are medium, long and varied is strong', () => {
    expect(measurePassword('abcdefgh').level).toBe('weak');
    expect(measurePassword('abcdefg1').level).toBe('medium');
    expect(measurePassword('Abcdefghij12').level).toBe('strong');
  });
});
