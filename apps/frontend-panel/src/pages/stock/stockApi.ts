// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from '@/api/http';

export type StockItem = { id: string; name: string; unit: string; kind: 'consumable' | 'reusable'; minimum: number; ingredientId: string | null };
export type StockResource = { id: string; name: string };
export type StockLine = { itemId: string; quantity: number };
export type ReturnedLine = { itemId: string; remaining: number; damaged: number; missing: number };
export type Stay = {
  reservationId: string; resourceId: string; code: string; guestName: string; checkIn: string; checkOut: string | null;
  check: { supplied: StockLine[]; returned: ReturnedLine[] | null; preparedAt: string; checkedAt: string | null } | null;
};
export const movementLabels = {
  entry: 'Entrada', exit: 'Saída', loss: 'Perda', adjust_in: 'Ajuste de entrada', adjust_out: 'Ajuste de saída',
  transfer: 'Transferência', consumption: 'Consumo', damage: 'Avaria', missing: 'Falta',
} as const;
type MovementKind = keyof typeof movementLabels;
export type ManualKind = Exclude<MovementKind, 'consumption' | 'damage' | 'missing'>;
export type StockData = {
  items: StockItem[]; resources: StockResource[]; balances: { itemId: string; resourceId: string | null; quantity: number }[];
  history: { id: string; itemId: string; kind: MovementKind; quantity: number; fromResourceId: string | null; toResourceId: string | null; reservationId: string | null; createdAt: string; note: string }[];
  plans: { resourceId: string; lines: StockLine[] }[]; stays: Stay[];
};

const BASE = '/stock';
export const stockApi = {
  list: (from: string, to: string) => request<StockData>(`${BASE}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  add: (body: Omit<StockItem, 'id' | 'minimum' | 'ingredientId'> & { minimum: string }) => request<StockItem>(`${BASE}/items`, { method: 'POST', body }),
  updateMinimum: (id: string, minimum: string) => request<StockItem>(`${BASE}/items/${id}`, { method: 'PATCH', body: { minimum } }),
  linkIngredient: (id: string, ingredientId: string | null) => request<StockItem>(`${BASE}/items/${id}/ingredient`, { method: 'PUT', body: { ingredientId } }),
  move: (body: { itemId: string; kind: ManualKind; quantity: string; fromResourceId: string | null; toResourceId: string | null; note: string; requestId: string }) =>
    request<unknown>(`${BASE}/movements`, { method: 'POST', body }),
  savePlan: (resourceId: string, lines: { itemId: string; quantity: string }[]) =>
    request<void>(`${BASE}/chalets/${resourceId}/plan`, { method: 'PUT', body: { lines } }),
  prepare: (stay: Stay, supplied: { itemId: string; quantity: string }[]) =>
    request<unknown>(`${BASE}/stays/${stay.reservationId}/${stay.resourceId}/prepare`, { method: 'POST', body: { supplied } }),
  checkout: (stay: Stay, returned: { itemId: string; remaining: string; missing: string; damaged: string }[]) =>
    request<unknown>(`${BASE}/stays/${stay.reservationId}/${stay.resourceId}/checkout`, { method: 'POST', body: { returned } }),
};

const quantityFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
export const formatStockQuantity = (quantity: number): string => quantityFormatter.format(quantity / 1_000);
export const stockBalance = (data: StockData, itemId: string, resourceId: string | null): number =>
  data.balances.find((entry) => entry.itemId === itemId && entry.resourceId === resourceId)?.quantity ?? 0;
export const resourceName = (data: StockData, id: string | null): string =>
  id === null ? 'Depósito' : data.resources.find((resource) => resource.id === id)?.name ?? 'Chalé';
