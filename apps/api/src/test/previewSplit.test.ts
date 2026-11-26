// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { clampSplitRatio, parseSplitState, ratioFromPointer } from '../../../frontend-panel/src/pages/site/preview/previewSplit';

describe('prévia dividida (Expandir)', () => {
  test('a divisória respeita os limites mínimo e máximo', () => {
    expect(clampSplitRatio(10)).toBe(25);
    expect(clampSplitRatio(90)).toBe(75);
    expect(clampSplitRatio(Number.NaN)).toBe(50);
    expect(ratioFromPointer({ pointerX: 700, gridLeft: 100, gridWidth: 1000 })).toBe(60);
    expect(ratioFromPointer({ pointerX: 0, gridLeft: 100, gridWidth: 1000 })).toBe(25);
    expect(ratioFromPointer({ pointerX: 5, gridLeft: 0, gridWidth: 0 })).toBe(50);
  });

  test('o que ficou guardado volta; lixo, vazio ou fora do intervalo cai no padrão fechado em 50%', () => {
    expect(parseSplitState(JSON.stringify({ isSplit: true, ratio: 62 }))).toEqual({ isSplit: true, ratio: 62 });
    expect(parseSplitState(JSON.stringify({ isSplit: true, ratio: 400 }))).toEqual({ isSplit: true, ratio: 75 });
    expect(parseSplitState(JSON.stringify({ isSplit: 'sim' }))).toEqual({ isSplit: false, ratio: 50 });
    expect(parseSplitState('{quebrado')).toEqual({ isSplit: false, ratio: 50 });
    expect(parseSplitState(null)).toEqual({ isSplit: false, ratio: 50 });
  });
});
