// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';
import type {
  BotText, BusinessHoursEntry, FaqEntry, FaqInput, MenuOption, MenuOptionInput, SiteSettings, StaffUser, Role,
} from './types';

export function listBotTexts(): Promise<BotText[]> { return request('/bot/texts'); }
export function saveBotText(key: string, body: string): Promise<BotText> {
  return request(`/bot/texts/${key}`, { method: 'PUT', body: { body } });
}
export function restoreBotText(key: string): Promise<BotText> {
  return request(`/bot/texts/${key}/restore`, { method: 'POST' });
}

export function listMenuOptions(): Promise<MenuOption[]> { return request('/bot/menu-options'); }
export function createMenuOption(input: MenuOptionInput): Promise<MenuOption> {
  return request('/bot/menu-options', { method: 'POST', body: input });
}
export function updateMenuOption(id: string, input: MenuOptionInput): Promise<MenuOption> {
  return request(`/bot/menu-options/${id}`, { method: 'PUT', body: input });
}
export function deleteMenuOption(id: string): Promise<void> {
  return request(`/bot/menu-options/${id}`, { method: 'DELETE' });
}

export function listFaq(): Promise<FaqEntry[]> { return request('/bot/faq'); }
export function createFaq(input: FaqInput): Promise<FaqEntry> {
  return request('/bot/faq', { method: 'POST', body: input });
}
export function updateFaq(id: string, input: FaqInput): Promise<FaqEntry> {
  return request(`/bot/faq/${id}`, { method: 'PUT', body: input });
}
export function deleteFaq(id: string): Promise<void> {
  return request(`/bot/faq/${id}`, { method: 'DELETE' });
}

export function getBusinessHours(): Promise<{ entries: BusinessHoursEntry[] }> {
  return request('/settings/business-hours');
}
export function saveBusinessHours(entries: BusinessHoursEntry[]): Promise<{ entries: BusinessHoursEntry[] }> {
  return request('/settings/business-hours', { method: 'PUT', body: { entries } });
}
export function getSiteSettings(): Promise<SiteSettings> { return request('/settings/site'); }
export function saveSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
  return request('/settings/site', { method: 'PUT', body: settings });
}

export function listStaff(): Promise<StaffUser[]> { return request('/staff'); }
export function createStaff(input: { name: string; email: string; password: string; role: Role }): Promise<StaffUser> {
  return request('/staff', { method: 'POST', body: input });
}
export function updateStaff(
  id: string,
  input: { name?: string; role?: Role; status?: 'active' | 'inactive'; password?: string },
): Promise<StaffUser> {
  return request(`/staff/${id}`, { method: 'PATCH', body: input });
}
