// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The front services forward /v1 to the api. A hop with no limit hung every call for 40 s+ when a reused connection died
// (production incident, 2026-12-26): the time to the first response byte is capped here, a dropped browser cancels the call,
// and a read (GET/HEAD) is tried once more on a fresh connection. A streaming body (server-sent events) is not capped:
// the timer ends when the headers arrive.
export const UPSTREAM_HEADERS_TIMEOUT_MS = 15_000;
const SAFE_METHODS = new Set(['GET', 'HEAD']);

export class UpstreamTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`api did not answer within ${timeoutMs} ms`);
    this.name = 'UpstreamTimeoutError';
  }
}

export type UpstreamFetchOptions = {
  readonly method: string;
  readonly clientSignal?: AbortSignal | undefined;
  readonly timeoutMs?: number | undefined;
  readonly fetchImpl?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
};

async function attempt(url: string, init: RequestInit, options: UpstreamFetchOptions, timeoutMs: number): Promise<Response> {
  const timeout = new AbortController();
  let didTimeOut = false;
  const timer = setTimeout(() => { didTimeOut = true; timeout.abort(); }, timeoutMs);
  const signal = options.clientSignal ? AbortSignal.any([timeout.signal, options.clientSignal]) : timeout.signal;
  try {
    return await (options.fetchImpl ?? fetch)(url, { ...init, signal });
  } catch (error) {
    if (didTimeOut) throw new UpstreamTimeoutError(timeoutMs);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUpstream(url: string, init: RequestInit, options: UpstreamFetchOptions): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? UPSTREAM_HEADERS_TIMEOUT_MS;
  const canRetry = SAFE_METHODS.has(options.method.toUpperCase());
  try {
    return await attempt(url, init, options, timeoutMs);
  } catch (error) {
    if (!canRetry || options.clientSignal?.aborted) throw error;
    return attempt(url, init, options, timeoutMs);
  }
}
