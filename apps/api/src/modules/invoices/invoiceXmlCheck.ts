// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const ISSUED_INVOICE_CHECK = { MATCH: 'match', MISMATCH: 'mismatch', UNREADABLE: 'unreadable' } as const;
export type IssuedInvoiceCheck = (typeof ISSUED_INVOICE_CHECK)[keyof typeof ISSUED_INVOICE_CHECK];

const SERVICE_VALUE = /<(?:\w+:)?vServ>\s*(\d+)(?:\.(\d{1,2}))?\s*<\/(?:\w+:)?vServ>/u;
const TAKER_BLOCK = /<(?:\w+:)?toma>([\s\S]*?)<\/(?:\w+:)?toma>/u;
const TAKER_DOCUMENT = /<(?:\w+:)?(?:CPF|CNPJ)>\s*([0-9A-Z]{11,14})\s*<\/(?:\w+:)?(?:CPF|CNPJ)>/u;

function centsOf(xml: string): number | undefined {
  const found = SERVICE_VALUE.exec(xml);
  if (!found?.[1]) return undefined;
  return Number(found[1]) * 100 + Number((found[2] ?? '').padEnd(2, '0'));
}

export function takerDocumentOf(xml: string): string | undefined {
  const block = TAKER_BLOCK.exec(xml)?.[1];
  return block ? TAKER_DOCUMENT.exec(block)?.[1] : undefined;
}

// A note found by the DPS number (E0014 or a lookup) is ours only if it carries the value and the taker we sent; otherwise the number was used by another note.
export function checkIssuedInvoice(params: { readonly xml: string; readonly amountCents: number; readonly takerDocument: string }): IssuedInvoiceCheck {
  const cents = centsOf(params.xml);
  const document = takerDocumentOf(params.xml);
  if (cents === undefined || document === undefined) return ISSUED_INVOICE_CHECK.UNREADABLE;
  return cents === params.amountCents && document === params.takerDocument ? ISSUED_INVOICE_CHECK.MATCH : ISSUED_INVOICE_CHECK.MISMATCH;
}
