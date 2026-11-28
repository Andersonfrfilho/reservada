// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SuggestionAction, SuggestionConditions } from '../../../api/src/shared/booking/profileSuggestions';
import { request } from './http';

export type { SuggestionAction, SuggestionConditions };

export type SuggestionRule = {
  id: string; name: string; conditions: SuggestionConditions; actionKind: SuggestionAction; actionRef: string | null; note: string;
  showToGuest: boolean; priority: number; isActive: boolean; actionLabel: string | null; isActionAvailable: boolean;
};

export type SuggestionRuleInput = {
  name: string; conditions: SuggestionConditions; actionKind: SuggestionAction; actionRef: string | null; note: string; showToGuest: boolean; isActive: boolean;
};

export type StaffSuggestion = {
  ruleId: string; actionKind: SuggestionAction; ruleName: string; reasons: string[]; note?: string;
  addon?: { id: string; name: string; description: string; priceLabel: string; priceCents: number | null; isChosen: boolean; isApplicable: boolean };
  coupon?: { id: string; title: string; text: string; discountLabel: string; code: string | null };
};

export function listSuggestionRules(): Promise<SuggestionRule[]> { return request('/suggestion-rules'); }
export function createSuggestionRule(input: SuggestionRuleInput): Promise<SuggestionRule[]> { return request('/suggestion-rules', { method: 'POST', body: input }); }
export function updateSuggestionRule(id: string, input: SuggestionRuleInput): Promise<SuggestionRule[]> { return request(`/suggestion-rules/${encodeURIComponent(id)}`, { method: 'PUT', body: input }); }
export function deleteSuggestionRule(id: string): Promise<SuggestionRule[]> { return request(`/suggestion-rules/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
export function reorderSuggestionRules(ids: readonly string[]): Promise<SuggestionRule[]> { return request('/suggestion-rules/order', { method: 'PUT', body: { ids } }); }
export function listReservationSuggestions(reservationId: string): Promise<StaffSuggestion[]> { return request(`/reservations/${encodeURIComponent(reservationId)}/suggestions`); }
