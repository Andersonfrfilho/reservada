// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ExpenseOccurrence, ExpenseRecurrence } from '@/api/expensesApi';
import type { IconName } from '@/ui/Icon';

export const RECURRENCE_OPTIONS: readonly { readonly id: ExpenseRecurrence; readonly label: string }[] = [
  { id: 'monthly', label: 'Todo mês' },
  { id: 'bimonthly', label: 'A cada 2 meses' },
  { id: 'quarterly', label: 'A cada 3 meses' },
  { id: 'yearly', label: 'Todo ano' },
  { id: 'fortnightly', label: 'Quinzenal (dia 15 e fim do mês)' },
];

export const STATUS_FILTER_OPTIONS = [
  { id: '', label: 'Todas' },
  { id: 'open', label: 'Em aberto' },
  { id: 'paid', label: 'Pagas' },
  { id: 'canceled', label: 'Canceladas' },
] as const;

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export type StatusView = { readonly label: string; readonly tone: string; readonly icon: IconName };

// An open bill reads by its due date: overdue, due today or upcoming.
export function statusViewOf(occurrence: Pick<ExpenseOccurrence, 'status' | 'dueDate'>, today: string): StatusView {
  if (occurrence.status === 'paid') return { label: 'Paga', tone: 'green', icon: 'check' };
  if (occurrence.status === 'canceled') return { label: 'Cancelada', tone: 'gray', icon: 'minus' };
  if (occurrence.dueDate < today) return { label: 'Vencida', tone: 'red', icon: 'alert' };
  if (occurrence.dueDate === today) return { label: 'Vence hoje', tone: 'amber', icon: 'clock' };
  return { label: 'A vencer', tone: 'gray', icon: 'calendar' };
}

// `yyyy-mm` ↔ first and last day of the month, and its name ("março de 2027").
export function monthPeriod(competence: string): { readonly from: string; readonly to: string } {
  const [year = 0, month = 1] = competence.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return { from: `${competence}-01`, to: `${competence}-${String(lastDay).padStart(2, '0')}` };
}

export function shiftMonth(competence: string, delta: number): string {
  const [year = 0, month = 1] = competence.split('-').map(Number);
  const shifted = new Date(year, month - 1 + delta, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(competence: string): string {
  const [year = '', month = '1'] = competence.split('-');
  const name = MONTH_NAMES[Number(month) - 1] ?? '';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${year}`;
}

export function installmentLabel(occurrence: Pick<ExpenseOccurrence, 'installmentNumber' | 'installmentsTotal'>): string | undefined {
  return occurrence.installmentNumber && occurrence.installmentsTotal ? `parcela ${occurrence.installmentNumber}/${occurrence.installmentsTotal}` : undefined;
}

// Splits a total into N monthly installments from the first due date; the cents left go to the first one, so the sum is exact.
export function splitInstallments(params: { readonly totalCents: number; readonly count: number; readonly firstDueDate: string }): { readonly amountCents: number; readonly dueDate: string }[] {
  const base = Math.floor(params.totalCents / params.count);
  const remainder = params.totalCents - base * params.count;
  const [year = 0, month = 1, day = 1] = params.firstDueDate.split('-').map(Number);
  return Array.from({ length: params.count }, (_, index) => {
    const lastDay = new Date(year, month + index, 0).getDate();
    const target = new Date(year, month - 1 + index, Math.min(day, lastDay));
    const dueDate = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
    return { amountCents: base + (index === 0 ? remainder : 0), dueDate };
  });
}
