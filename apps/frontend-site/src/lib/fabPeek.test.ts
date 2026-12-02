// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { FabPeek } from '../showcase/components/FabPeek';
import { FAB_PEEK_SESSION_KEY, markPeekShown, shouldSchedulePeek, wasPeekShown } from './fabPeek';

const READY = { hasFigure: true, isEnabled: true, isAutoLayout: true, isReducedMotion: false, wasShown: false } as const;

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; }, clear: () => values.clear(), key: () => null,
    getItem: (key) => values.get(key) ?? null, removeItem: (key) => { values.delete(key); }, setItem: (key, value) => { values.set(key, value); },
  };
}

const BLOCKED_STORAGE = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
};

describe('shouldSchedulePeek', () => {
  test('schedules on a touch/narrow layout with a figure, the peek on and nothing shown yet', () => {
    expect(shouldSchedulePeek(READY)).toBe(true);
  });

  test.each([
    ['no figure', { hasFigure: false }],
    ['peek turned off in the panel', { isEnabled: false }],
    ['desktop pointer (hover is the trigger)', { isAutoLayout: false }],
    ['reduced motion', { isReducedMotion: true }],
    ['already shown this session', { wasShown: true }],
  ])('does not schedule: %s', (_name, change) => {
    expect(shouldSchedulePeek({ ...READY, ...change })).toBe(false);
  });
});

describe('session memory', () => {
  test('remembers the peek for the session', () => {
    const storage = memoryStorage();
    expect(wasPeekShown(storage)).toBe(false);
    markPeekShown(storage);
    expect(storage.getItem(FAB_PEEK_SESSION_KEY)).toBe('1');
    expect(wasPeekShown(storage)).toBe(true);
  });

  test('blocked or missing storage never throws and counts as not shown', () => {
    expect(wasPeekShown(BLOCKED_STORAGE)).toBe(false);
    expect(() => markPeekShown(BLOCKED_STORAGE)).not.toThrow();
    expect(wasPeekShown(undefined)).toBe(false);
    expect(() => markPeekShown(undefined)).not.toThrow();
  });
});

describe('FabPeek markup', () => {
  test('without a figure nothing is drawn', () => {
    expect(renderToStaticMarkup(FabPeek({ figureUrl: undefined, assistantName: 'Nome' }))).toBe('');
  });

  test('with a figure: decorative figure and a greeting using the assistant name', () => {
    const html = renderToStaticMarkup(FabPeek({ figureUrl: '/v1/public/x/media/abc', assistantName: 'Nome' }));
    expect(html).toContain('class="fab-peek" aria-hidden="true"');
    expect(html).toContain('src="/v1/public/x/media/abc"');
    expect(html).toContain('alt=""');
    expect(html).toContain('Oi! Eu sou o Nome. Posso ajudar?');
  });

  test('without a name the greeting is the anonymous one', () => {
    const html = renderToStaticMarkup(FabPeek({ figureUrl: '/img', assistantName: '' }));
    expect(html).toContain('Oi! Posso ajudar?');
    expect(html).not.toContain('Eu sou');
  });
});
