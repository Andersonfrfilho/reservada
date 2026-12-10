// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

export type LiveItem = { readonly code: string; readonly status: string };
export type LiveChange = { readonly kind: 'reservation' | 'order'; readonly code: string; readonly status: string };

// What moved between two reads of the guest area: a reservation or an order that was already there and now has another status.
// A new item is not a change (the guest just made it, or it appeared on the first read).
export function diffStatuses(params: { readonly kind: LiveChange['kind']; readonly before: readonly LiveItem[] | undefined; readonly after: readonly LiveItem[] }): LiveChange[] {
  if (params.before === undefined) return [];
  const previous = new Map(params.before.map((item) => [item.code, item.status]));
  return params.after.filter((item) => previous.has(item.code) && previous.get(item.code) !== item.status).map((item) => ({ kind: params.kind, code: item.code, status: item.status }));
}
