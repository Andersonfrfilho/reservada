// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { InvoiceStatus } from '@/api/invoicesApi';
import { CANCEL_CONFIRM_ARMING_MS, canCancelInvoice, canConfirmCancel, describeRetry, isCancelReasonValid, summarizeInvoices } from './invoiceSummary';

const list = (...statuses: InvoiceStatus[]) => statuses.map((status) => ({ status }));

describe('summarizeInvoices', () => {
  test('no notes', () => {
    expect(summarizeInvoices([])).toEqual({ count: 0, top: undefined, pill: 'none', alert: undefined });
  });
  test('one note shows its own status', () => {
    expect(summarizeInvoices(list('authorized'))).toEqual({ count: 1, top: 'authorized', pill: 'status', alert: undefined });
    expect(summarizeInvoices(list('needs_taker_document'))).toMatchObject({ pill: 'status', alert: 'needs-document' });
  });
  test('four settled notes show a count in the tone of the most relevant', () => {
    expect(summarizeInvoices(list('authorized', 'cancelled', 'authorized', 'pending'))).toEqual({ count: 4, top: 'pending', pill: 'count', alert: undefined });
  });
  test('a refused note among others raises the alert and the status pill', () => {
    expect(summarizeInvoices(list('authorized', 'rejected', 'authorized', 'authorized'))).toEqual({ count: 4, top: 'rejected', pill: 'status', alert: 'failed' });
    expect(summarizeInvoices(list('failed', 'needs_taker_document'))).toMatchObject({ top: 'needs_taker_document', alert: 'needs-document' });
  });
});

describe('describeRetry', () => {
  const clock = (iso: string): string => iso.slice(11, 16);
  const base = { status: 'pending' as InvoiceStatus, jobAttempts: 2, maxAttempts: 6, nextRunAt: '2026-12-17T14:30:00.000Z' };
  test('shows attempt and next time', () => {
    expect(describeRetry(base, clock)).toBe('Tentativa 2 de 6, próxima às 14:30');
  });
  test('first try not made yet', () => {
    expect(describeRetry({ ...base, jobAttempts: 0 }, clock)).toBe('Aguardando a primeira de 6 tentativas, próxima às 14:30');
  });
  test('no time when there is no next run', () => {
    expect(describeRetry({ ...base, nextRunAt: null }, clock)).toBe('Tentativa 2 de 6');
  });
  test('nothing without a job or when not pending', () => {
    expect(describeRetry({ ...base, jobAttempts: null }, clock)).toBeUndefined();
    expect(describeRetry({ ...base, status: 'authorized' }, clock)).toBeUndefined();
  });
});

describe('cancel rules', () => {
  test('reason needs 15 trimmed characters', () => {
    expect(isCancelReasonValid('curto')).toBe(false);
    expect(isCancelReasonValid('   quatorze chars   ')).toBe(false);
    expect(isCancelReasonValid('quinze caracter')).toBe(true);
    expect(isCancelReasonValid('x'.repeat(301))).toBe(false);
  });
  test('only the owner on an authorized note', () => {
    expect(canCancelInvoice({ status: 'authorized', isOwner: true })).toBe(true);
    expect(canCancelInvoice({ status: 'authorized', isOwner: false })).toBe(false);
    expect(canCancelInvoice({ status: 'pending', isOwner: true })).toBe(false);
    expect(canCancelInvoice({ status: 'cancelled', isOwner: true })).toBe(false);
  });
});

describe('canConfirmCancel', () => {
  test('a key held down (auto-repeat) never confirms', () => {
    expect(canConfirmCancel({ shownAt: 0, now: 5_000, isRepeat: true })).toBe(false);
  });
  test('right after the confirmation appears it does not confirm yet', () => {
    expect(canConfirmCancel({ shownAt: 1_000, now: 1_000 + CANCEL_CONFIRM_ARMING_MS - 1, isRepeat: false })).toBe(false);
  });
  test('a deliberate activation after the pause confirms', () => {
    expect(canConfirmCancel({ shownAt: 1_000, now: 1_000 + CANCEL_CONFIRM_ARMING_MS, isRepeat: false })).toBe(true);
  });
});
