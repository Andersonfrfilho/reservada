// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DynamicChoiceOption, DynamicChoicePage } from '@adatechnology/meta-whatsapp-contracts';

import type { MenuItemView } from '@/modules/catalog/menuItems.service';
import { truncate } from '@/shared/text/normalizeText';
import { minutesFromTime, weekdayOf } from '@/shared/time/dates';

import { CONTEXT_KEY, MAXIMUM_INVALID_ANSWERS } from './botFlows.constant';

type FlowContext = Readonly<Record<string, unknown>>;

const LIST_ROW_TITLE = 24;
const LIST_ROW_DESCRIPTION = 72;

export function readText(context: FlowContext, key: string): string | undefined {
  const value = context[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

export function readNumber(context: FlowContext, key: string): number | undefined {
  const value = context[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function listRow(params: { readonly id: string; readonly title: string; readonly description?: string }): DynamicChoiceOption {
  return {
    id: params.id,
    title: truncate(params.title, LIST_ROW_TITLE),
    ...(params.description ? { description: truncate(params.description, LIST_ROW_DESCRIPTION) } : {}),
  };
}

export function pageOf(params: { readonly options: readonly DynamicChoiceOption[]; readonly page: number; readonly pageSize: number }): DynamicChoicePage {
  const start = params.page * params.pageSize;
  return { options: params.options.slice(start, start + params.pageSize), hasMore: start + params.pageSize < params.options.length };
}

// A failed app check: counts toward the handoff, like the runner's own invalid answers.
export function failedCheck(context: FlowContext): Record<string, unknown> {
  const count = (readNumber(context, CONTEXT_KEY.INVALID_COUNT) ?? 0) + 1;
  return { [CONTEXT_KEY.CHECK_PASSED]: false, [CONTEXT_KEY.INVALID_COUNT]: Math.min(count, MAXIMUM_INVALID_ANSWERS) };
}

export function passedCheck(values: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...values, [CONTEXT_KEY.CHECK_PASSED]: true, [CONTEXT_KEY.INVALID_COUNT]: 0 };
}

export function pluralize(params: { readonly count: number; readonly one: string; readonly many: string }): string {
  return params.count === 1 ? params.one : params.many;
}

// Dishes the kitchen serves on that day (and at that time, when the dish has serving hours).
export function availableItems(params: { readonly items: readonly MenuItemView[]; readonly date?: string; readonly time?: string }): MenuItemView[] {
  const { date, time } = params;
  return params.items.filter((item) => {
    if (date && !item.weekdays.includes(weekdayOf(date))) return false;
    if (!time || !item.serveFrom || !item.serveUntil) return true;
    const minutes = minutesFromTime(time);
    return minutes >= minutesFromTime(item.serveFrom) && minutes <= minutesFromTime(item.serveUntil);
  });
}

export function categoriesOf(items: readonly MenuItemView[]): string[] {
  return [...new Set(items.map((item) => item.category))];
}
