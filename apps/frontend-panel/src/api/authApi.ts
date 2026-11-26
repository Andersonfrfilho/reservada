// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { refreshLogin, request, setAccessToken } from './http';
import type { LoginResult, StaffMe } from './types';

export async function login(params: { email: string; password: string; rememberMe?: boolean }): Promise<StaffMe> {
  const result = await request<LoginResult>('/auth/login', { method: 'POST', body: params, isAuthless: true });
  setAccessToken(result.accessToken);
  return result.staff;
}

export async function logout(): Promise<void> {
  await request<void>('/auth/logout', { method: 'POST' }).catch(() => undefined);
  setAccessToken(undefined);
}

export async function restoreSession(): Promise<StaffMe | undefined> {
  return (await refreshLogin())?.staff;
}
