// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type OfferedPackage = {
  readonly id: string; readonly name: string; readonly url: string; readonly estimateCents?: number; readonly fromCents: number | null;
  // Takes the group on the dates the robot collected (and is free then).
  readonly fits: boolean;
};
export type PackageOffer = { readonly text: string; readonly packages: readonly OfferedPackage[]; readonly selectedIds: readonly string[] };

// `packageIds` absent = the ones that fit; an empty list = none.
export function getPackageOffer(conversationId: string, packageIds?: readonly string[]): Promise<PackageOffer> {
  return request(`/conversations/${encodeURIComponent(conversationId)}/package-offer`, packageIds ? { query: { ids: packageIds.join(',') } } : {});
}
