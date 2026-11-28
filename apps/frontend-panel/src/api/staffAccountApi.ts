// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { RecoverAccountParams } from '@adatechnology/user-ui';

import { request } from './http';
import type { StaffUser } from './types';

export type OwnAccount = {
  readonly email: string;
  readonly isEmailVerified: boolean;
  readonly phone: string | null;
  readonly isPhoneVerified: boolean;
};

export function getOwnAccount(): Promise<OwnAccount> {
  return request<OwnAccount>('/me/account');
}

export function changeOwnPassword(params: { readonly currentPassword: string; readonly newPassword: string }): Promise<void> {
  return request<void>('/me/password', { method: 'POST', body: params });
}

export function requestOwnEmailChange(params: { readonly currentPassword: string; readonly newEmail: string }): Promise<void> {
  return request<void>('/me/email/change', { method: 'POST', body: params });
}

export function changeOwnPhone(params: { readonly currentPassword: string; readonly phone: string }): Promise<{ readonly phone: string | null; readonly isPhoneVerified: boolean }> {
  return request('/me/phone', { method: 'POST', body: params });
}

export function confirmEmailChange(token: string): Promise<void> {
  return request<void>('/auth/email/confirm', { method: 'POST', body: { token }, isAuthless: true });
}

export function recoverStaffAccess(params: { readonly staffId: string } & RecoverAccountParams): Promise<StaffUser> {
  const { staffId, ...body } = params;
  return request<StaffUser>(`/staff/${staffId}/recovery`, { method: 'POST', body });
}
