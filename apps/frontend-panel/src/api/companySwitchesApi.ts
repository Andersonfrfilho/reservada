// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type CompanySwitches = { readonly isWelcomeSurpriseEnabled: boolean; readonly isSiteRequestWhatsAppEnabled: boolean; readonly isUndecidedPackageAllowed: boolean; readonly isSiteChatEnabled: boolean; readonly isOrderPaymentEnabled: boolean };

export function fetchCompanySwitches(): Promise<CompanySwitches> {
  return request('/company/switches');
}

export function saveCompanySwitches(switches: CompanySwitches): Promise<CompanySwitches> {
  return request('/company/switches', { method: 'PUT', body: switches });
}
