// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash, randomUUID } from 'node:crypto';

// Keys carry only the tenant id and a random id: no filename, phone number or any personal data.
export function buildObjectKey(params: { readonly tenantId: string; readonly area: 'images' | 'whatsapp' | 'expenses' | 'invoices' }): string {
  return `tenants/${params.tenantId}/${params.area}/${randomUUID()}`;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
