// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StayQuoteView } from '../api/types';

export type PayMethod = 'pix' | 'card' | 'boleto';

// The ways to pay the server's latest quote offers for these dates; a boleto needs the CPF typed on the form, so a signed-in guest is not offered it.
export function offeredPaymentMethods(params: { readonly quote: StayQuoteView | undefined; readonly isBoletoAllowed: boolean }): readonly PayMethod[] {
  if (params.quote?.status !== 'priced') return [];
  return (params.quote.paymentMethods ?? []).filter((method) => method !== 'boleto' || params.isBoletoAllowed);
}

// The method the form shows and sends: the guest's choice while the quote still offers it, otherwise the first offered one.
// A choice made for other dates (card picked, then the stay moved closer to check-in) is never sent: the server would refuse it.
export function effectivePaymentMethod(params: { readonly chosen: PayMethod | '' | undefined; readonly offered: readonly PayMethod[] }): PayMethod | undefined {
  const { chosen, offered } = params;
  return chosen !== undefined && chosen !== '' && offered.includes(chosen) ? chosen : offered[0];
}
