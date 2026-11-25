// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash, randomBytes } from 'node:crypto';

import { SignJWT, jwtVerify } from 'jose';

import { environment } from '@/config/environment';
import type { StaffPrincipal } from '@/infra/http/http.types';

import { STAFF_ROLES, type StaffRole } from './permissions.constant';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 14 * 24 * 60 * 60;
export const STAFF_REFRESH_COOKIE = 'reservada_refresh';
export const STAFF_REFRESH_COOKIE_PATH = '/v1/auth';
const ACCESS_TOKEN_AUDIENCE = 'reservada-panel';
const secretKey = new TextEncoder().encode(environment.JWT_SECRET);

export function generateOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createAccessToken(principal: StaffPrincipal): Promise<string> {
  return new SignJWT({ tenantId: principal.tenantId, role: principal.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(principal.staffId)
    .setAudience(ACCESS_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secretKey);
}

export async function verifyAccessToken(token: string): Promise<StaffPrincipal | undefined> {
  try {
    const { payload } = await jwtVerify(token, secretKey, { audience: ACCESS_TOKEN_AUDIENCE, algorithms: ['HS256'] });
    const role = payload['role'];
    const tenantId = payload['tenantId'];
    if (typeof payload.sub !== 'string' || typeof tenantId !== 'string' || !isStaffRole(role)) return undefined;
    return { staffId: payload.sub, tenantId, role };
  } catch {
    return undefined;
  }
}

function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value);
}
