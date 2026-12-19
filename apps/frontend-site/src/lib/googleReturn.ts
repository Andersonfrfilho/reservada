// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const RETURN_PARAMETER = 'google';

export type GoogleReturn = 'ok' | 'error';

let pending: GoogleReturn | undefined;

// Google sends the guest back to `/conta?google=ok|erro`: remember how it went and take it out of the address (analytics and Referer see the URL), without reloading.
export function captureGoogleReturn(): void {
  const url = new URL(window.location.href);
  const value = url.searchParams.get(RETURN_PARAMETER);
  if (value === null) return;
  pending = value === 'ok' ? 'ok' : 'error';
  url.searchParams.delete(RETURN_PARAMETER);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function peekGoogleReturn(): GoogleReturn | undefined {
  return pending;
}

export function clearGoogleReturn(): void {
  pending = undefined;
}
