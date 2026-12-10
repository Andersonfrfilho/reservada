// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { parseStoredMoneyToCents, type ExpensePeriodSummary } from '@adatechnology/expense-contracts';
import type { ExpenseModule } from '@adatechnology/expense-module';

// Port: the revenue of the period. The host plugs the financial closing here (gross sale, offers and coupons, net, received);
// a host without a closing can answer with what was received (`basis: 'received'`, gross and discount null).
export type FinanceRevenue = {
  readonly basis: 'received' | 'closing';
  readonly grossCents: number | null;
  readonly discountCents: number | null;
  // Sales of the period net of offers and coupons (competence).
  readonly netCents: number;
  // Money that came in during the period, refunds already out (cash).
  readonly receivedCents: number;
};
export type FinanceRevenueSource = (params: { readonly tenantId: string; readonly from: string; readonly to: string }) => Promise<FinanceRevenue>;

export type FinanceResult = {
  readonly period: { readonly from: string; readonly to: string };
  readonly revenue: FinanceRevenue;
  readonly expenses: {
    readonly paidCents: number;
    readonly openCents: number;
    readonly overdueCents: number;
    readonly totalCents: number;
    readonly count: ExpensePeriodSummary['count'];
    readonly byCategory: readonly { readonly categoryId: string; readonly categoryName: string; readonly paidCents: number; readonly openCents: number; readonly totalCents: number }[];
  };
  // `realized` (cash): received minus what was already paid. `projected` (competence): net sales minus every bill of the period, paid or not.
  readonly profit: { readonly realizedCents: number; readonly projectedCents: number; readonly marginPercent: number | null };
};

function cents(value: string): number {
  return Number(parseStoredMoneyToCents(value) ?? 0n);
}

// Result of the period: revenue minus the accounts to pay whose due date falls in the period (canceled ones out).
export class FinanceResultService {
  constructor(private readonly dependencies: { readonly expenses: ExpenseModule; readonly revenueOf: FinanceRevenueSource }) {}

  async resultOf(params: { readonly tenantId: string; readonly from: string; readonly to: string }): Promise<FinanceResult> {
    const [revenue, summary] = await Promise.all([
      this.dependencies.revenueOf(params),
      this.dependencies.expenses.expenses.summarize({ companyId: params.tenantId, from: params.from, to: params.to }),
    ]);
    const paidCents = cents(summary.paid);
    const totalCents = cents(summary.total);
    const projectedCents = revenue.netCents - totalCents;
    return {
      period: { from: params.from, to: params.to },
      revenue,
      expenses: {
        paidCents, openCents: cents(summary.open), overdueCents: cents(summary.overdue), totalCents, count: summary.count,
        byCategory: summary.byCategory.map((category) => ({ categoryId: category.categoryId, categoryName: category.categoryName, paidCents: cents(category.paid), openCents: cents(category.open), totalCents: cents(category.expected) }))
          .sort((left, right) => right.totalCents - left.totalCents),
      },
      profit: { realizedCents: revenue.receivedCents - paidCents, projectedCents, marginPercent: revenue.netCents > 0 ? Math.round((projectedCents / revenue.netCents) * 1000) / 10 : null },
    };
  }
}
