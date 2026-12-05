// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

// Accounts to pay: routes of the SDK module (`@adatechnology/expense-module`) mounted by the api, plus the attachments kept by the Reservada.
export type ExpenseKind = 'fixed' | 'variable';
export type ExpenseRecurrence = 'monthly' | 'bimonthly' | 'quarterly' | 'yearly' | 'fortnightly';
export type OccurrenceStatus = 'open' | 'paid' | 'canceled';

export type ExpenseCategory = { readonly id: string; readonly name: string; readonly active: boolean };

export type ExpenseOccurrence = {
  readonly id: string;
  readonly expenseId: string;
  readonly expenseName: string;
  readonly expenseKind: ExpenseKind;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly supplier: string | null;
  readonly dueDate: string;
  readonly expectedAmount: string;
  readonly paidAmount: string | null;
  readonly paidAt: string | null;
  readonly status: OccurrenceStatus;
  readonly installmentNumber: number | null;
  readonly installmentsTotal: number | null;
};

export type ExpenseSummary = {
  readonly count: { readonly open: number; readonly overdue: number; readonly paid: number; readonly canceled: number };
  readonly total: string;
  readonly open: string;
  readonly overdue: string;
  readonly paid: string;
};

export type NewExpense = {
  readonly kind: ExpenseKind;
  readonly name: string;
  readonly categoryId: string;
  readonly expectedAmount: string;
  readonly supplier?: string;
  readonly notes?: string;
  readonly recurrence?: ExpenseRecurrence;
  readonly dueDay?: number;
  readonly dueDate?: string;
  readonly installments?: readonly { readonly amount: string; readonly dueDate: string }[];
};

export type ExpenseAttachment = { readonly id: string; readonly expenseId: string; readonly occurrenceId: string | null; readonly fileName: string; readonly mimeType: string; readonly bytes: number; readonly createdAt: string };

export type OccurrenceFilter = { readonly from: string; readonly to: string; readonly status?: string; readonly search?: string };

const LIST_LIMIT = 500;

export const expensesApi = {
  categories: () => request<ExpenseCategory[]>('/expense-categories'),
  createCategory: (name: string) => request<ExpenseCategory>('/expense-categories', { method: 'POST', body: { name } }),
  occurrences: (filter: OccurrenceFilter) => request<ExpenseOccurrence[]>('/expense-occurrences', { query: { ...filter, limit: LIST_LIMIT } }),
  summary: (filter: OccurrenceFilter) => request<ExpenseSummary>('/expense-summary', { query: { from: filter.from, to: filter.to, search: filter.search } }),
  create: (expense: NewExpense) => request<{ expense: { id: string } }>('/expenses', { method: 'POST', body: expense }),
  settle: (occurrenceId: string, body: { paidAmount: string; paidAt: string; settlementNote?: string }) =>
    request<ExpenseOccurrence>(`/expense-occurrences/${occurrenceId}/settlement`, { method: 'POST', body }),
  reopen: (occurrenceId: string) => request<ExpenseOccurrence>(`/expense-occurrences/${occurrenceId}/settlement`, { method: 'DELETE' }),
  cancel: (occurrenceId: string, reason?: string) => request<ExpenseOccurrence>(`/expense-occurrences/${occurrenceId}/cancellation`, { method: 'POST', body: reason ? { reason } : {} }),
  deactivate: (expenseId: string) => request<unknown>(`/expenses/${expenseId}`, { method: 'PATCH', body: { active: false } }),
  attachments: (expenseId: string) => request<ExpenseAttachment[]>(`/expenses/${expenseId}/attachments`),
  attach: (expenseId: string, file: File, occurrenceId?: string) => {
    const formData = new FormData();
    formData.set('file', file);
    if (occurrenceId) formData.set('occurrenceId', occurrenceId);
    return request<ExpenseAttachment>(`/expenses/${expenseId}/attachments`, { method: 'POST', formData });
  },
  removeAttachment: (attachmentId: string) => request<void>(`/expense-attachments/${attachmentId}`, { method: 'DELETE' }),
  attachmentLink: (attachmentId: string) => request<{ url: string }>(`/expense-attachments/${attachmentId}/link`, { method: 'POST' }),
};

export type FinanceResult = {
  readonly period: { readonly from: string; readonly to: string };
  readonly revenue: { readonly basis: 'received' | 'closing'; readonly grossCents: number | null; readonly discountCents: number | null; readonly netCents: number; readonly receivedCents: number };
  readonly expenses: {
    readonly paidCents: number; readonly openCents: number; readonly overdueCents: number; readonly totalCents: number;
    readonly count: ExpenseSummary['count'];
    readonly byCategory: readonly { readonly categoryId: string; readonly categoryName: string; readonly paidCents: number; readonly openCents: number; readonly totalCents: number }[];
  };
  readonly profit: { readonly realizedCents: number; readonly projectedCents: number; readonly marginPercent: number | null };
};

export function getFinanceResult(period: { from: string; to: string }): Promise<FinanceResult> {
  return request('/finance/result', { query: period });
}

// "1234.5" (module) → 123450 cents; and back: 123450 → "1234.50".
export function moneyToCents(value: string | null): number {
  if (value === null || value === '') return 0;
  const [whole = '0', fraction = ''] = value.split('.');
  const sign = whole.startsWith('-') ? -1 : 1;
  return sign * (Math.abs(Number(whole)) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2)));
}

export function centsToMoney(cents: number): string {
  return (cents / 100).toFixed(2);
}
