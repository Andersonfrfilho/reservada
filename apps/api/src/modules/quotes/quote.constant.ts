// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const QUOTE_TAG = 'Cotação';
export const QUOTE_STATUS = { PRICED: 'priced', ON_REQUEST: 'on_request' } as const;
export const QUOTE_COUPON_STATUS = { APPLIED: 'applied', INVALID: 'invalid' } as const;

export const QUOTE_MESSAGE = {
  PAST_CHECK_IN: 'Escolha uma data de hoje em diante',
  COUPON_NOT_APPLICABLE: 'Este cupom não se aplica a esta reserva',
  COUPON_UNAVAILABLE: 'Cupons indisponíveis no momento',
  ON_REQUEST: 'Este pacote é sob consulta: a equipe envia o valor.',
  FULL_PAYMENT_DUE: 'O prazo do saldo já passou: o valor total é cobrado agora.',
  NO_BOLETO: 'Boleto indisponível: a entrada é muito próxima.',
} as const;

export const QUOTE_RATE_LIMIT = { limit: 60, windowMs: 60_000 } as const;
