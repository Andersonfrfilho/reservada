// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import { describe, expect, test } from 'bun:test';

type Listener = (event: unknown) => void;
type Shown = { readonly title: string; readonly options: { readonly body: string; readonly tag?: string; readonly data: { readonly url: string } } };

const SOURCE = readFileSync(new URL('../../../frontend-panel/public/sw.js', import.meta.url), 'utf8');

function loadWorker() {
  const listeners = new Map<string, Listener>();
  const shown: Shown[] = [];
  const opened: string[] = [];
  const navigated: string[] = [];
  const fakeSelf = {
    location: { origin: 'https://reservas.example.test' },
    addEventListener: (name: string, listener: Listener) => listeners.set(name, listener),
    skipWaiting: () => undefined,
    registration: { showNotification: async (title: string, options: Shown['options']) => { shown.push({ title, options }); } },
    clients: {
      claim: async () => undefined,
      matchAll: async () => [{ url: 'https://reservas.example.test/painel/conversas', navigate: async (url: string) => { navigated.push(url); }, focus: async () => undefined }],
      openWindow: async (url: string) => { opened.push(url); },
    },
  };
  runInNewContext(SOURCE, { self: fakeSelf, URL, Promise });
  return { listeners, shown, opened, navigated, fakeSelf };
}

async function push(worker: ReturnType<typeof loadWorker>, payload: unknown): Promise<void> {
  const pending: Promise<unknown>[] = [];
  worker.listeners.get('push')?.({ data: { json: () => payload }, waitUntil: (promise: Promise<unknown>) => pending.push(promise) });
  await Promise.all(pending);
}

async function click(worker: ReturnType<typeof loadWorker>, url: string): Promise<void> {
  const pending: Promise<unknown>[] = [];
  worker.listeners.get('notificationclick')?.({ notification: { close: () => undefined, data: { url } }, waitUntil: (promise: Promise<unknown>) => pending.push(promise) });
  await Promise.all(pending);
}

describe('panel service worker', () => {
  test('shows title and body, and the item link stays inside the panel', async () => {
    const worker = loadWorker();
    await push(worker, { title: 'Nova pré-reserva pelo site', body: 'Maria · Chalé', data: { notificationId: 'n-1', url: '/reservas?q=AB12' } });
    expect(worker.shown[0]?.title).toBe('Nova pré-reserva pelo site');
    expect(worker.shown[0]?.options).toMatchObject({ body: 'Maria · Chalé', tag: 'n-1', data: { url: '/painel/reservas?q=AB12' } });
  });

  test('an external or protocol-relative link falls back to the panel home', async () => {
    const worker = loadWorker();
    for (const url of ['https://evil.test/x', '//evil.test/x', 'javascript:alert(1)']) await push(worker, { title: 'x', body: '', data: { url } });
    expect(worker.shown.every((entry) => entry.options.data.url === '/painel/')).toBe(true);
  });

  test('a push without data or body still shows a titled notice', async () => {
    const worker = loadWorker();
    await push(worker, {});
    expect(worker.shown[0]?.title).toBe('Novo aviso');
  });

  test('clicking focuses the open panel window and navigates it to the item', async () => {
    const worker = loadWorker();
    await click(worker, '/painel/reservas?q=AB12');
    expect(worker.navigated).toEqual(['https://reservas.example.test/painel/reservas?q=AB12']);
    expect(worker.opened).toEqual([]);
  });

  test('has no fetch handler: API answers are never cached by the worker', () => {
    expect(loadWorker().listeners.has('fetch')).toBe(false);
  });
});
