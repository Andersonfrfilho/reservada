// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { decideFirstGesture, isMenuPath } from './autoStart';

const base = { isOn: false, hasStoredChoice: false, startsAutomatically: true, pathname: '/' };

describe('decideFirstGesture', () => {
  test('visitante novo com a opção ligada começa baixinho no primeiro gesto', () => {
    expect(decideFirstGesture(base)).toBe('auto-start');
  });

  test('sem a opção da empresa, nada toca sozinho', () => {
    expect(decideFirstGesture({ ...base, startsAutomatically: false })).toBe('none');
  });

  test('quem pausou antes (escolha guardada desligada) nunca é religado', () => {
    expect(decideFirstGesture({ ...base, hasStoredChoice: true })).toBe('none');
  });

  test('quem deixou ligado volta no primeiro gesto, com ou sem a opção', () => {
    expect(decideFirstGesture({ ...base, isOn: true, hasStoredChoice: true })).toBe('resume');
    expect(decideFirstGesture({ ...base, isOn: true, hasStoredChoice: true, startsAutomatically: false })).toBe('resume');
  });

  test('no cardápio espera, sem começar', () => {
    expect(decideFirstGesture({ ...base, pathname: '/cardapio' })).toBe('wait');
    expect(decideFirstGesture({ ...base, pathname: '/site/cardapio/pratos' })).toBe('wait');
  });
});

describe('isMenuPath', () => {
  test('só o segmento cardapio conta', () => {
    expect(isMenuPath('/cardapio')).toBe(true);
    expect(isMenuPath('/cardapios-antigos')).toBe(false);
    expect(isMenuPath('/')).toBe(false);
  });
});
