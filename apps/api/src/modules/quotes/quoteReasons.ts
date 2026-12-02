// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { NIGHT_PRICE_REASON, type NightPriceLine } from '@/shared/booking/holidayPricing';
import { formatIsoDateBr } from '@/shared/time/dates';

import { QUOTE_MESSAGE } from './quote.constant';

const NIGHT_REASON_TEXT: Readonly<Record<string, (holidayName: string | null) => string>> = {
  [NIGHT_PRICE_REASON.SEASON]: () => 'preço de temporada',
  [NIGHT_PRICE_REASON.HOLIDAY]: (name) => `feriado${name ? ` (${name})` : ''}`,
  [NIGHT_PRICE_REASON.EVE]: (name) => `véspera de feriado${name ? ` (${name})` : ''}`,
  [NIGHT_PRICE_REASON.BRIDGE]: () => 'emenda de feriado',
};

// One line per night whose price is not the plain one: the guest sees why it costs what it costs.
export function describeNightReasons(nights: readonly NightPriceLine[]): string[] {
  return nights.flatMap((night) => {
    const describe = NIGHT_REASON_TEXT[night.reason];
    return describe ? [`${formatIsoDateBr(night.date)}: ${describe(night.holidayName)}`] : [];
  });
}

export function describePaymentReasons(params: { readonly isFullPaymentDue: boolean; readonly hasBoleto: boolean }): string[] {
  return [
    ...(params.isFullPaymentDue ? [QUOTE_MESSAGE.FULL_PAYMENT_DUE] : []),
    ...(params.hasBoleto ? [] : [QUOTE_MESSAGE.NO_BOLETO]),
  ];
}
