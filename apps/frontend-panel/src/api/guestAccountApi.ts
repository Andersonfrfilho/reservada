// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type GuestAccountView = {
  readonly guestId: string;
  readonly isEmailVerified: boolean;
  readonly isPhoneVerified: boolean;
  readonly isLocked: boolean;
  readonly maskedCpf: string | null;
  readonly reservationCodes: readonly string[];
};
export type RecoverGuestAccountInput = { readonly email?: string; readonly unlock?: true };

export type PhoneVerificationOption = { readonly id: string; readonly label: string; readonly isAvailable: boolean; readonly reason?: string };
export type PhoneVerificationSetting = { readonly selected: string; readonly options: readonly PhoneVerificationOption[] };

export function fetchGuestAccount(customerId: string): Promise<GuestAccountView | null> {
  return request(`/clients/customers/${customerId}/guest-account`);
}

export function recoverGuestAccount(customerId: string, input: RecoverGuestAccountInput): Promise<void> {
  return request(`/clients/customers/${customerId}/guest-account/recovery`, { method: 'POST', body: input });
}

export function fetchPhoneVerification(): Promise<PhoneVerificationSetting> {
  return request('/company/phone-verification');
}

export function savePhoneVerification(method: string): Promise<PhoneVerificationSetting> {
  return request('/company/phone-verification', { method: 'PUT', body: { method } });
}

export type GuestActivationMode = 'optional' | 'required';

export function fetchGuestActivation(): Promise<{ readonly mode: GuestActivationMode }> {
  return request('/company/guest-activation');
}

export function saveGuestActivation(mode: GuestActivationMode): Promise<{ readonly mode: GuestActivationMode }> {
  return request('/company/guest-activation', { method: 'PUT', body: { mode } });
}
