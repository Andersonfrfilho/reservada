// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { UserApi } from '@adatechnology/user-ui';

import { ApiError } from '@/api/http';
import { confirmStaffPasswordReset, requestStaffPasswordReset } from '@/api/messagesApi';
import type { StaffMe } from '@/api/types';

const NOT_AVAILABLE = new ApiError(501, { code: 'NOT_AVAILABLE', message: 'Peça ao dono do estabelecimento para trocar sua senha.' });

// The sign-in and password recovery screens of `@adatechnology/user-ui` are used: the session itself stays in AuthContext
// (permissions, tenant, simulator flag), so the screen signs in through it.
export function createPanelUserApi(signIn: (params: { email: string; password: string; rememberMe?: boolean }) => Promise<StaffMe>): UserApi {
  return {
    signIn: async (params) => {
      const staff = await signIn({ email: params.email.trim(), password: params.password, ...(params.rememberMe === undefined ? {} : { rememberMe: params.rememberMe }) });
      return {
        accessToken: '', expiresInSeconds: 0, refreshToken: '', refreshExpiresInSeconds: 0,
        user: { id: staff.id, email: staff.email, name: staff.name, role: staff.role, isActive: true },
      };
    },
    signOut: async () => undefined,
    getProfile: () => Promise.reject(NOT_AVAILABLE),
    updateProfile: () => Promise.reject(NOT_AVAILABLE),
    requestPasswordReset: (email) => requestStaffPasswordReset(email.trim()),
    confirmPasswordReset: (params) => confirmStaffPasswordReset({ token: params.token, password: params.newPassword }),
  };
}
