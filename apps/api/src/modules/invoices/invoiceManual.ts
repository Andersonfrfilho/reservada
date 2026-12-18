// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

export const MANUAL_ITEM_LIMIT = 20;
export const SERVICE_DESCRIPTION_LIMIT = 2000;
const MAXIMUM_UNIT_CENTS = 100_000_000;

export const manualItemSchema = z.object({
  description: z.string().trim().min(2).max(120),
  quantity: z.number().int().min(1).max(999),
  unitCents: z.number().int().min(1).max(MAXIMUM_UNIT_CENTS),
});
export const manualInvoiceBodySchema = z.object({
  items: z.array(manualItemSchema).min(1).max(MANUAL_ITEM_LIMIT),
  takerDocument: z.string().trim().min(11).max(20).optional(),
  confirmProduction: z.boolean().optional(),
});
export type ManualItem = z.infer<typeof manualItemSchema>;

const formatReais = (cents: number): string => `R$ ${(cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDay = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function totalOfManualItems(items: readonly ManualItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity * item.unitCents, 0);
}

// What the note says about what was sold: each line with its quantity and unit value, in the order the owner typed.
export function describeManualItems(items: readonly ManualItem[]): string {
  const text = items.map((item) => `${item.quantity} x ${item.description} (${formatReais(item.unitCents)})`).join('; ');
  return text.slice(0, SERVICE_DESCRIPTION_LIMIT);
}

// The automatic note names the reservation and the stay, so the taker and the accountant can tell which service it covers.
export function describeAutomaticService(params: { readonly base: string; readonly code: string; readonly checkIn: string; readonly checkOut: string | null }): string {
  const period = params.checkOut && params.checkOut !== params.checkIn ? `${formatDay(params.checkIn)} a ${formatDay(params.checkOut)}` : formatDay(params.checkIn);
  return `${params.base} — reserva ${params.code}, ${period}`.slice(0, SERVICE_DESCRIPTION_LIMIT);
}
