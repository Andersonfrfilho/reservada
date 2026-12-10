// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { LIVE_RESERVATION_STATUSES } from '@/modules/reservations/reservation.types';

export const RECIPES_BASE_PATH = '/v1/recipes';
export const RECIPES_READ_SCOPE = 'recipes:read';
export const RECIPES_WRITE_SCOPE = 'recipes:write';
export const RECIPES_TAG = 'Fichas técnicas';
// The module's opaque product reference for a dish of the "Cardápio" catalog.
export const PLANNED_SOURCE = { ORDERS: 'orders', TABLES: 'tables' } as const;
export type PlannedSource = (typeof PLANNED_SOURCE)[keyof typeof PLANNED_SOURCE];
export const PLANNED_ORDER_STATUSES = ['pending', 'confirmed'] as const;
export const PLANNED_RESERVATION_STATUSES = ['pending', ...LIVE_RESERVATION_STATUSES] as const;
