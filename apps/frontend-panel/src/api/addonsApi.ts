// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AddonRules, AddonView } from '../../../api/src/shared/booking/addons';
import { request } from './http';

export type { AddonRules, AddonView };

// Active add-ons, for the reservation form (needs the reservations permission).
export function listAddons(): Promise<AddonView[]> { return request('/addons'); }

// Every add-on with its rules, for the "Opcionais" tab (needs the catalog permission).
export function listAddonRules(): Promise<AddonView[]> { return request('/addon-rules'); }

export function saveAddonRules(addonId: string, rules: AddonRules): Promise<void> {
  return request(`/addon-rules/${encodeURIComponent(addonId)}`, { method: 'PUT', body: rules });
}

export type AddonGroup = { id: string; name: string; position: number; addonCount: number };

export function listAddonGroups(): Promise<AddonGroup[]> { return request('/addon-groups'); }
export function createAddonGroup(name: string): Promise<AddonGroup[]> { return request('/addon-groups', { method: 'POST', body: { name } }); }
export function updateAddonGroup(groupId: string, change: { name?: string; position?: number }): Promise<AddonGroup[]> {
  return request(`/addon-groups/${encodeURIComponent(groupId)}`, { method: 'PATCH', body: change });
}
export function deleteAddonGroup(groupId: string): Promise<AddonGroup[]> { return request(`/addon-groups/${encodeURIComponent(groupId)}`, { method: 'DELETE' }); }

export type AddonInput = {
  groupName: string; name: string; description: string; priceCents: number | null; priceNote: string; position: number; isPaused: boolean; rules: AddonRules;
};

export function createAddon(input: AddonInput): Promise<AddonView> { return request('/addons', { method: 'POST', body: input }); }
export function updateAddon(addonId: string, input: AddonInput): Promise<void> { return request(`/addons/${encodeURIComponent(addonId)}`, { method: 'PUT', body: input }); }
