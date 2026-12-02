// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { splitLinkedText } from './linkedTextParts';

describe('splitLinkedText', () => {
  test('links only the bracketed label, not the words before it', () => {
    expect(splitLinkedText('conheça opções na aba [Eventos](/#eventos)')).toEqual([{ text: 'conheça opções na aba ' }, { text: 'Eventos', target: '/#eventos' }]);
  });
  test('keeps text after the link and drops external targets', () => {
    expect(splitLinkedText('veja [o site](https://x.com) ou [Eventos](/#eventos).')).toEqual([
      { text: 'veja ' }, { text: 'o site' }, { text: ' ou ' }, { text: 'Eventos', target: '/#eventos' }, { text: '.' },
    ]);
  });
});
