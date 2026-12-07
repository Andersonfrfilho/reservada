// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The card networks a saved card may show (Stripe's names); the card itself is typed only in Stripe's own form.
export type CardBrand = 'elo' | 'hipercard' | 'amex' | 'diners' | 'visa' | 'mastercard';

export const CARD_BRAND_LABEL: Readonly<Record<CardBrand, string>> = { elo: 'Elo', hipercard: 'Hipercard', amex: 'American Express', diners: 'Diners Club', visa: 'Visa', mastercard: 'Mastercard' };
