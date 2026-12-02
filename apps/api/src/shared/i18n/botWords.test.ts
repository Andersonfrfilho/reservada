// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { countedPhrase, describeBabies, weekdayName } from './botWords';

describe('bot words', () => {
  test('counted phrases follow each language', () => {
    expect(countedPhrase({ locale: 'pt-BR', noun: 'night', count: 1 })).toBe('1 noite');
    expect(countedPhrase({ locale: 'en', noun: 'person', count: 2 })).toBe('2 people');
    expect(countedPhrase({ locale: 'es', noun: 'child', count: 3 })).toBe('3 niños');
    expect(countedPhrase({ locale: 'zh-CN', noun: 'night', count: 2 })).toBe('2晚');
  });

  test('weekday names: Portuguese keeps "-feira", the others use their own names', () => {
    expect(weekdayName({ isoDate: '2026-12-11', locale: 'pt-BR' })).toBe('sexta-feira');
    expect(weekdayName({ isoDate: '2026-12-12', locale: 'pt-BR' })).toBe('sábado');
    expect(weekdayName({ isoDate: '2026-12-11', locale: 'en' })).toBe('Friday');
    expect(weekdayName({ isoDate: '2026-12-11', locale: 'es' })).toBe('viernes');
    expect(weekdayName({ isoDate: '2026-12-11', locale: 'zh-CN' })).toBe('星期五');
  });

  test('babies label', () => {
    expect(describeBabies({ locale: 'pt-BR', count: 2 })).toBe('os 2 bebês');
    expect(describeBabies({ locale: 'en', count: 1 })).toBe('the baby');
  });
});
