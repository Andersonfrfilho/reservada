// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type OfferedPackage = { readonly id: string; readonly name: string; readonly url: string; readonly estimateCents?: number; readonly fromCents: number | null };
export type PackageOffer = { readonly text: string; readonly packages: readonly OfferedPackage[] };

export function getPackageOffer(conversationId: string): Promise<PackageOffer> {
  return request(`/conversations/${encodeURIComponent(conversationId)}/package-offer`);
}
