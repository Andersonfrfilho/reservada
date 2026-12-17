// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { summarizeInvoices, type InvoiceStatus } from './invoiceSummary';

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
