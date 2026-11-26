// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const CLAIM_QUERY_PARAMETER = 'vincular';

// Kept in memory only: never in storage, never in the URL once read (pixel, analytics and Referer see the URL).
let pendingToken: string | undefined;

export function captureClaimToken(): void {
  const url = new URL(window.location.href);
  const token = url.searchParams.get(CLAIM_QUERY_PARAMETER);
  if (token === null) return;
  pendingToken = token.trim() || undefined;
  url.searchParams.delete(CLAIM_QUERY_PARAMETER);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function peekClaimToken(): string | undefined {
  return pendingToken;
}

export function clearClaimToken(): void {
  pendingToken = undefined;
}
