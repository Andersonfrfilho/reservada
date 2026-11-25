// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DEFAULT_TENANT_SLUG } from './constants';

const TENANT_SLUG_PATTERN = /^[a-z0-9-]{1,64}$/;

export function resolveTenantSlug(search: string): string {
  const requested = new URLSearchParams(search).get('tenant');
  if (requested !== null && TENANT_SLUG_PATTERN.test(requested)) return requested;
  return DEFAULT_TENANT_SLUG;
}

export const TENANT_SLUG = resolveTenantSlug(window.location.search);
