// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, it } from 'bun:test';

import { fetchUpstream, UpstreamTimeoutError } from '@/infra/http/upstreamFetch';

const hangs = (_url: string, init: RequestInit): Promise<Response> => new Promise((_resolve, reject) => {
  init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
});

describe('upstream fetch (the front never waits forever for the api)', () => {
  it('gives up after the limit with a timeout error', async () => {
    let calls = 0;
    const fetchImpl = (url: string, init: RequestInit): Promise<Response> => { calls += 1; return hangs(url, init); };
    await expect(fetchUpstream('http://api/x', {}, { method: 'POST', timeoutMs: 20, fetchImpl })).rejects.toBeInstanceOf(UpstreamTimeoutError);
    expect(calls).toBe(1);
  });

  it('retries a read once and succeeds on the fresh attempt', async () => {
    let calls = 0;
    const fetchImpl = (url: string, init: RequestInit): Promise<Response> => {
      calls += 1;
      return calls === 1 ? hangs(url, init) : Promise.resolve(new Response('ok'));
    };
    const response = await fetchUpstream('http://api/x', {}, { method: 'GET', timeoutMs: 20, fetchImpl });
    expect(await response.text()).toBe('ok');
    expect(calls).toBe(2);
  });

  it('does not retry a write, so a login is never sent twice', async () => {
    let calls = 0;
    const fetchImpl = (url: string, init: RequestInit): Promise<Response> => { calls += 1; return hangs(url, init); };
    await expect(fetchUpstream('http://api/auth/login', {}, { method: 'POST', timeoutMs: 20, fetchImpl })).rejects.toBeInstanceOf(UpstreamTimeoutError);
    expect(calls).toBe(1);
  });

  it('stops when the browser goes away and does not retry', async () => {
    let calls = 0;
    const client = new AbortController();
    const fetchImpl = (url: string, init: RequestInit): Promise<Response> => { calls += 1; return hangs(url, init); };
    const pending = fetchUpstream('http://api/x', {}, { method: 'GET', timeoutMs: 5_000, clientSignal: client.signal, fetchImpl });
    client.abort();
    await expect(pending).rejects.not.toBeInstanceOf(UpstreamTimeoutError);
    expect(calls).toBe(1);
  });

  it('does not cap a response that already started (event streams stay open)', async () => {
    const fetchImpl = (): Promise<Response> => Promise.resolve(new Response(new ReadableStream({ start: (controller) => { setTimeout(() => { controller.enqueue(new TextEncoder().encode('late')); controller.close(); }, 60); } })));
    const response = await fetchUpstream('http://api/stream', {}, { method: 'GET', timeoutMs: 20, fetchImpl });
    expect(await response.text()).toBe('late');
  });
});
