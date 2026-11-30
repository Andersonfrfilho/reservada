// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { selectStaleSeeds } from './refreshUntouchedTemplates';

const DEFAULTS = [{ key: 'bot.welcome', channel: 'whatsapp', locale: 'pt-BR', body: 'novo' }, { key: 'bot.menu', channel: 'whatsapp', locale: 'pt-BR', body: 'menu' }];

describe('selectStaleSeeds', () => {
  test('an untouched seed whose default changed follows the new default', () => {
    const stored = [{ id: 'a', key: 'bot.welcome', channel: 'whatsapp', locale: 'pt-BR', version: 1, body: 'antigo' }];
    expect(selectStaleSeeds({ stored, defaults: DEFAULTS })).toEqual([{ id: 'a', body: 'novo' }]);
  });

  test('a text the company edited (a later version exists) is never touched', () => {
    const stored = [
      { id: 'a', key: 'bot.welcome', channel: 'whatsapp', locale: 'pt-BR', version: 1, body: 'antigo' },
      { id: 'b', key: 'bot.welcome', channel: 'whatsapp', locale: 'pt-BR', version: 2, body: 'da empresa' },
    ];
    expect(selectStaleSeeds({ stored, defaults: DEFAULTS })).toEqual([]);
  });

  test('a seed already equal to the default, or without a definition, is left alone', () => {
    const stored = [
      { id: 'a', key: 'bot.menu', channel: 'whatsapp', locale: 'pt-BR', version: 1, body: 'menu' },
      { id: 'c', key: 'bot.gone', channel: 'whatsapp', locale: 'pt-BR', version: 1, body: 'x' },
    ];
    expect(selectStaleSeeds({ stored, defaults: DEFAULTS })).toEqual([]);
  });
});
