// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

import type { GuestCharge, GuestPayment } from '../api/types';
import { PaymentStepBoundary } from './components/PaymentStepBoundary';
import { PAYER_MESSAGE_KEYS, payerLocaleOf, paymentStepOf } from './paymentStep';

const PIX_CHARGE: GuestCharge = {
  purpose: 'deposit', kind: 'pix', status: 'pending', amountCents: 100_000, currency: 'BRL', dueAt: '2030-06-16T15:00:00.000Z',
  pix: { copyPaste: '000201FAKE', qrCodeBase64: 'iVBOR' }, paymentUrl: null, boleto: null,
};
const SITE_LOCALES = ['pt-BR', 'en', 'es', 'zh-CN'] as const;

describe('payment step after the hold', () => {
  test('a confirmed stay with the balance open shows the balance charge to pay (T3.4/T3.9)', () => {
    const balance: GuestCharge = { ...PIX_CHARGE, purpose: 'balance' };
    expect(paymentStepOf({ state: 'balance_due', charges: [balance] }, 'pix')).toEqual({ kind: 'pay', charge: balance });
    expect(paymentStepOf({ state: 'paid', charges: [] }, 'pix')).toEqual({ kind: 'hidden' });
  });

  test('nothing is shown when the company does not charge (no payment) or there is nothing left to pay', () => {
    expect(paymentStepOf(undefined)).toEqual({ kind: 'hidden' });
    expect(paymentStepOf({ state: 'none', charges: [] })).toEqual({ kind: 'hidden' });
    expect(paymentStepOf({ state: 'paid', charges: [{ ...PIX_CHARGE, status: 'approved', pix: null }] })).toEqual({ kind: 'hidden' });
    expect(paymentStepOf({ state: 'ready', charges: [] })).toEqual({ kind: 'hidden' });
    expect(paymentStepOf({ state: 'clearing', charges: [{ ...PIX_CHARGE, status: 'approved', pix: null }] })).toEqual({ kind: 'clearing' });
    expect(paymentStepOf({ state: 'refunded', charges: [] })).toEqual({ kind: 'hidden' });
  });

  test('a ready payment shows the pending charge to pay; a charge still being made or failed says so', () => {
    const ready: GuestPayment = { state: 'ready', charges: [{ ...PIX_CHARGE, status: 'approved' }, PIX_CHARGE] };
    expect(paymentStepOf(ready)).toEqual({ kind: 'pay', charge: PIX_CHARGE });
    expect(paymentStepOf({ state: 'charge_pending', charges: [] })).toEqual({ kind: 'creating' });
    expect(paymentStepOf({ state: 'charge_failed', charges: [] })).toEqual({ kind: 'failed' });
  });

  test('a boleto without a charge sends the guest to the guest area instead of waiting; the other methods keep waiting', () => {
    for (const state of ['charge_pending', 'charge_failed'] as const) expect(paymentStepOf({ state, charges: [] }, 'boleto')).toEqual({ kind: 'boletoLater' });
    expect(paymentStepOf({ state: 'ready', charges: [PIX_CHARGE] }, 'boleto')).toEqual({ kind: 'pay', charge: PIX_CHARGE });
    expect(paymentStepOf({ state: 'charge_pending', charges: [] }, 'pix')).toEqual({ kind: 'creating' });
  });

  test('a failure inside the payment step is caught by the boundary instead of blanking the success content', () => {
    expect(PaymentStepBoundary.getDerivedStateFromError()).toEqual({ hasFailed: true });
    const boundary = new PaymentStepBoundary({ children: null, onClose: () => undefined });
    expect(boundary.state).toEqual({ hasFailed: false });
    expect(boundary.render()).toBeNull();
    boundary.state = PaymentStepBoundary.getDerivedStateFromError();
    expect(boundary.render()).not.toBeNull();
  });

  test('the payments component gets pt-BR or English formatting; the other languages bring their own words', () => {
    expect(['pt-BR', 'en', 'es', 'zh-CN'].map(payerLocaleOf)).toEqual(['pt-BR', 'en', 'pt-BR', 'pt-BR']);
  });

  test('every site language has the words of the payer card and of the notes', () => {
    for (const locale of SITE_LOCALES) {
      const scope = JSON.parse(readFileSync(new URL(`../i18n/locales/${locale}/payment.locale.json`, import.meta.url), 'utf8')) as { payer: Record<string, string>; creating: string; failed: string; boletoLater: string; unavailable: string; description: string };
      for (const key of PAYER_MESSAGE_KEYS) expect(scope.payer[key], `${locale} ${key}`).toBeTruthy();
      expect(Object.keys(scope.payer).sort()).toEqual([...PAYER_MESSAGE_KEYS].sort());
      for (const text of [scope.creating, scope.failed, scope.boletoLater, scope.unavailable, scope.description]) expect(text).toBeTruthy();
    }
  });
});
