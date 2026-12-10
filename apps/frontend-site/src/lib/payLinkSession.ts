// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const STORAGE_KEY = 'reservada:pay-link';

export type PayLinkKey = { readonly code: string; readonly token: string };

// The pay link carries a signed token in its address. The page reads it once, keeps it only for this tab's session (so a reload still works) and takes it out of the address bar,
// like the other token links of the site: it should not stay in the history or travel in a Referer.
export function readPayLinkKey(params: { readonly search: string; readonly storage: Pick<Storage, 'getItem' | 'setItem'> }): PayLinkKey | undefined {
  const query = new URLSearchParams(params.search);
  const code = query.get('reserva')?.trim() ?? '';
  const token = query.get('t')?.trim() ?? '';
  if (code !== '' && token !== '') {
    try { params.storage.setItem(STORAGE_KEY, JSON.stringify({ code, token })); } catch { /* private mode: the link works until a reload */ }
    return { code, token };
  }
  try {
    const kept = JSON.parse(params.storage.getItem(STORAGE_KEY) ?? 'null') as Partial<PayLinkKey> | null;
    return typeof kept?.code === 'string' && typeof kept.token === 'string' && kept.code !== '' && kept.token !== '' ? { code: kept.code, token: kept.token } : undefined;
  } catch {
    return undefined;
  }
}
