// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ManualInvoiceItem } from '@/api/invoicesApi';
import { formatCents, maskCurrencyInput, parseCurrencyInput } from '@/lib/format';

export const MANUAL_ITEMS_MAXIMUM = 20;
export const MANUAL_DESCRIPTION_MINIMUM = 2;
export const MANUAL_DESCRIPTION_MAXIMUM = 120;
export const MANUAL_QUANTITY_MAXIMUM = 999;
export const MANUAL_UNIT_MAXIMUM_CENTS = 100_000_000;

export type DraftItem = { readonly key: string; readonly description: string; readonly quantity: number; readonly unitMasked: string };
export type ItemErrors = { readonly description?: string; readonly unit?: string };

export function createDraftItem(params: { readonly key: string; readonly description: string; readonly unitCents: number }): DraftItem {
  return { key: params.key, description: params.description, quantity: 1, unitMasked: params.unitCents > 0 ? maskCurrencyInput(String(params.unitCents)) : '' };
}

export function balanceOf(suggestion: { readonly reservationValueCents: number; readonly invoicedCents: number }): number {
  return Math.max(0, suggestion.reservationValueCents - suggestion.invoicedCents);
}

export function unitCentsOf(item: DraftItem): number {
  return parseCurrencyInput(item.unitMasked);
}

// Caps the typed digits so the mask never goes above R$ 1.000.000,00.
export function maskUnitInput(rawValue: string): string {
  const masked = maskCurrencyInput(rawValue);
  return parseCurrencyInput(masked) > MANUAL_UNIT_MAXIMUM_CENTS ? maskCurrencyInput(rawValue.slice(0, -1)) : masked;
}

export function validateTakerDocument(value: string): string | undefined {
  const length = value.replace(/\D/gu, '').length;
  if (length === 0 || length === 11 || length === 14) return undefined;
  return 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).';
}

export function lineCents(item: DraftItem): number {
  return unitCentsOf(item) * item.quantity;
}

export function totalCents(items: readonly DraftItem[]): number {
  return items.reduce((sum, item) => sum + lineCents(item), 0);
}

export function validateItem(item: DraftItem): ItemErrors {
  const length = item.description.trim().length;
  return {
    ...(length < MANUAL_DESCRIPTION_MINIMUM ? { description: `Descreva com pelo menos ${MANUAL_DESCRIPTION_MINIMUM} caracteres.` } : {}),
    ...(length > MANUAL_DESCRIPTION_MAXIMUM ? { description: `No máximo ${MANUAL_DESCRIPTION_MAXIMUM} caracteres.` } : {}),
    ...(unitCentsOf(item) < 1 ? { unit: 'Informe o valor unitário.' } : {}),
    ...(unitCentsOf(item) > MANUAL_UNIT_MAXIMUM_CENTS ? { unit: 'No máximo R$ 1.000.000,00 por unidade.' } : {}),
  };
}

export function isDraftValid(items: readonly DraftItem[]): boolean {
  if (items.length < 1 || items.length > MANUAL_ITEMS_MAXIMUM) return false;
  return items.every((item) => {
    const errors = validateItem(item);
    return errors.description === undefined && errors.unit === undefined && item.quantity >= 1 && item.quantity <= MANUAL_QUANTITY_MAXIMUM;
  });
}

export function toApiItems(items: readonly DraftItem[]): readonly ManualInvoiceItem[] {
  return items.map((item) => ({ description: item.description.trim(), quantity: item.quantity, unitCents: unitCentsOf(item) }));
}

// "2 x Café da manhã (R$ 10,00)"
export function describeInvoiceItem(item: ManualInvoiceItem): string {
  return `${item.quantity} x ${item.description} (${formatCents(item.unitCents)})`;
}

// Real notes need the explicit confirmation; a test note never does.
export function canSubmitManual(params: { readonly canIssue: boolean; readonly environment: string | null; readonly isRealConfirmed: boolean; readonly items: readonly DraftItem[]; readonly takerDocument?: string }): boolean {
  if (validateTakerDocument(params.takerDocument ?? '') !== undefined) return false;
  if (!params.canIssue || params.environment === null || !isDraftValid(params.items)) return false;
  return params.environment !== 'producao' || params.isRealConfirmed;
}

// The API names a field as "takerDocument" or "items.0.description"; map it to the screen's fields.
export function mapManualErrors(errors: Readonly<Record<string, string>> | undefined): { readonly taker?: string; readonly items: Readonly<Record<number, ItemErrors>>; readonly general?: string } {
  const items: Record<number, ItemErrors> = {};
  let taker: string | undefined;
  let general: string | undefined;
  for (const [path, message] of Object.entries(errors ?? {})) {
    const match = /^items\.(\d+)\.(description|quantity|unitCents)$/u.exec(path);
    if (path === 'takerDocument') taker = message;
    else if (match) items[Number(match[1])] = { ...items[Number(match[1])], ...(match[2] === 'description' ? { description: message } : { unit: message }) };
    else general ??= message;
  }
  return { ...(taker === undefined ? {} : { taker }), items, ...(general === undefined ? {} : { general }) };
}
