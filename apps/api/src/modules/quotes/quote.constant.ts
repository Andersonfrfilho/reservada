// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const QUOTE_TAG = 'Cotação';
export const QUOTE_STATUS = { PRICED: 'priced', ON_REQUEST: 'on_request' } as const;
export const QUOTE_COUPON_STATUS = { APPLIED: 'applied', INVALID: 'invalid', SUPERSEDED: 'superseded' } as const;

export const QUOTE_MESSAGE = {
  PAST_CHECK_IN: 'Escolha uma data de hoje em diante',
  COUPON_NOT_APPLICABLE: 'Este cupom não se aplica a esta reserva',
  COUPON_UNAVAILABLE: 'Cupons indisponíveis no momento',
  ON_REQUEST: 'Este pacote é sob consulta: a equipe envia o valor.',
  FULL_PAYMENT_DUE: 'O prazo do saldo já passou: o valor total é cobrado agora.',
  NO_BOLETO: 'Boleto indisponível: a entrada é muito próxima.',
} as const;

export const QUOTE_MESSAGE_CHECK_OUT = 'A saída precisa ser depois da entrada';
// The boleto issue rule belongs to the charges task; until then the quote assumes a boleto issued today and due in this many days.
export const BOLETO_ASSUMED_DUE_DAYS = 3;
// Calendar days read after the last day to pay a boleto: enough for 3 business days over weekends and holidays.
export const BOLETO_CLEARING_LOOKAHEAD_DAYS = 14;
// The calendar loaded for the balance date: 90 business days (the rule's maximum) stay inside half a year even with holidays.
export const BALANCE_CALENDAR_LOOKBACK_DAYS = 180;
export const COUPON_CHECK_RATE_LIMIT = { limit: 20, windowMs: 10 * 60_000 } as const;
// The answer to a typed code with a typed contact says whether that contact already used it: few per hour per IP.
export const COUPON_WITH_CONTACT_RATE_LIMIT = { limit: 10, windowMs: 60 * 60_000 } as const;
export const QUOTE_RATE_LIMIT = { limit: 60, windowMs: 60_000 } as const;
