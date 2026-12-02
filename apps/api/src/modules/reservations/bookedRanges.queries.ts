// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { packageResources, reservationResourceClaims } from '@/infra/database/schema';

export type BookedRange = { readonly packageId: string; readonly from: string; readonly to: string };

type ClaimRow = { readonly resourceId: string; readonly from: string; readonly to: string };

// Days held on the spaces of the packages (spec 006), as ranges with an exclusive `to`. A package with linked spaces is
// busy whenever any of them is held (by itself or by another package sharing the space); without links, by itself only.
export async function listBookedRangesBySpaces(params: {
  readonly database: Database; readonly tenantId: string; readonly from: string; readonly to: string; readonly packageId?: string | undefined;
}): Promise<BookedRange[]> {
  const { database, tenantId } = params;
  const links = await database.select({ packageId: packageResources.packageId, resourceId: packageResources.resourceId })
    .from(packageResources).where(eq(packageResources.tenantId, tenantId));
  const spacesOf = (packageId: string): string[] => {
    const linked = links.filter((link) => link.packageId === packageId).map((link) => link.resourceId);
    return linked.length > 0 ? linked : [packageId];
  };
  const window = sql`daterange(${params.from}::date, ${params.to}::date, '[)')`;
  const conditions = [eq(reservationResourceClaims.tenantId, tenantId), sql`${reservationResourceClaims.period} && ${window}`];
  if (params.packageId) conditions.push(inArray(reservationResourceClaims.resourceId, spacesOf(params.packageId)));
  const claims: ClaimRow[] = await database.select({
    resourceId: reservationResourceClaims.resourceId,
    from: sql<string>`lower(${reservationResourceClaims.period})::text`, to: sql<string>`upper(${reservationResourceClaims.period})::text`,
  }).from(reservationResourceClaims).where(and(...conditions)).orderBy(sql`lower(${reservationResourceClaims.period})`);
  if (params.packageId) {
    const packageId = params.packageId;
    return claims.map((claim) => ({ packageId, from: claim.from, to: claim.to }));
  }
  return claims.flatMap((claim) => {
    const sharing = links.filter((link) => link.resourceId === claim.resourceId).map((link) => link.packageId);
    const owners = sharing.length > 0 ? sharing : [claim.resourceId];
    return owners.map((packageId) => ({ packageId, from: claim.from, to: claim.to }));
  });
}
