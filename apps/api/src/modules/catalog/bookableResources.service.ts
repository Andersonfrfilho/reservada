// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { bookableResources, packageResources, reservations } from '@/infra/database/schema';
import { DATE_HOLDING_STATUSES } from '@/modules/reservations/reservation.types';
import { DomainError, NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

const EXCLUSION_VIOLATION = '23P01';
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const KEY_MAXIMUM_LENGTH = 80;

export type BookableResourceView = { readonly id: string; readonly key: string; readonly name: string; readonly packageIds: readonly string[] };
export type PackageResourceLinks = { readonly resourceIds: readonly string[]; readonly holdsCheckoutDay: boolean };

export class ResourceLinksConflictError extends DomainError {
  constructor() {
    super({
      code: ERROR_CODES.RESOURCE_LINKS_CONFLICT, status: 409,
      message: 'Já há reservas confirmadas que ocupariam a mesma unidade nos mesmos dias. Mude as datas de uma delas antes.',
    });
  }
}

function errorCodeOf(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  return (error as { code?: unknown }).code ?? (error as { cause?: { code?: unknown } }).cause?.code;
}

export function resourceKeyOf(name: string): string {
  const key = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return key.slice(0, KEY_MAXIMUM_LENGTH) || 'unidade';
}

// Bookable spaces ("Unidades" in the panel) and which of them each package occupies (spec 006). The database is the
// guarantee: the trigger turns every confirmed reservation into day claims on its spaces, guarded by an exclusion constraint.
export class BookableResourcesService {
  constructor(private readonly database: Database) {}

  async list(tenantId: string): Promise<BookableResourceView[]> {
    const rows = await this.database.select().from(bookableResources).where(eq(bookableResources.tenantId, tenantId)).orderBy(asc(bookableResources.name));
    const links = await this.database.select({ resourceId: packageResources.resourceId, packageId: packageResources.packageId })
      .from(packageResources).where(eq(packageResources.tenantId, tenantId));
    return rows.map((row) => ({
      id: row.id, key: row.key, name: row.name, packageIds: links.filter((link) => link.resourceId === row.id).map((link) => link.packageId),
    }));
  }

  async create(params: { readonly tenantId: string; readonly name: string; readonly key?: string }): Promise<BookableResourceView> {
    const key = params.key ?? resourceKeyOf(params.name);
    try {
      const [row] = await this.database.insert(bookableResources).values({ tenantId: params.tenantId, key, name: params.name.trim() }).returning();
      if (!row) throw new NotFoundError('Unidade');
      return { id: row.id, key: row.key, name: row.name, packageIds: [] };
    } catch (error) {
      if (errorCodeOf(error) === UNIQUE_VIOLATION) throw new ValidationError('Já existe uma unidade com esse nome', { field: 'name' });
      throw error;
    }
  }

  async rename(params: { readonly tenantId: string; readonly resourceId: string; readonly name: string }): Promise<void> {
    const [row] = await this.database.update(bookableResources).set({ name: params.name.trim(), updatedAt: new Date() })
      .where(and(eq(bookableResources.tenantId, params.tenantId), eq(bookableResources.id, params.resourceId))).returning({ id: bookableResources.id });
    if (!row) throw new NotFoundError('Unidade');
  }

  // Removing a space frees the days it held; the packages that used it fall back to their other spaces (or to themselves).
  async remove(params: { readonly tenantId: string; readonly resourceId: string }): Promise<void> {
    await this.inConflictGuard(async (transaction) => {
      const linked = await transaction.select({ packageId: packageResources.packageId }).from(packageResources)
        .where(and(eq(packageResources.tenantId, params.tenantId), eq(packageResources.resourceId, params.resourceId)));
      const [row] = await transaction.delete(bookableResources)
        .where(and(eq(bookableResources.tenantId, params.tenantId), eq(bookableResources.id, params.resourceId))).returning({ id: bookableResources.id });
      if (!row) throw new NotFoundError('Unidade');
      await resyncConfirmed({ executor: transaction, tenantId: params.tenantId, packageIds: linked.map((link) => link.packageId) });
    });
  }

  async linksByPackage(tenantId: string): Promise<Map<string, PackageResourceLinks>> {
    const rows = await this.database.select().from(packageResources).where(eq(packageResources.tenantId, tenantId));
    const byPackage = new Map<string, PackageResourceLinks>();
    for (const row of rows) {
      const current = byPackage.get(row.packageId);
      byPackage.set(row.packageId, { resourceIds: [...(current?.resourceIds ?? []), row.resourceId], holdsCheckoutDay: row.holdsCheckoutDay });
    }
    return byPackage;
  }

  // Replaces the spaces of a package and re-applies the claims of its confirmed reservations in the same transaction: a link
  // that would put two confirmed bookings on the same space and day is refused (409) and nothing changes.
  async setPackageLinks(params: { readonly tenantId: string; readonly packageId: string; readonly links: PackageResourceLinks }): Promise<void> {
    const resourceIds = [...new Set(params.links.resourceIds)];
    await this.inConflictGuard(async (transaction) => {
      if (resourceIds.length > 0) {
        const found = await transaction.select({ id: bookableResources.id }).from(bookableResources)
          .where(and(eq(bookableResources.tenantId, params.tenantId), inArray(bookableResources.id, resourceIds)));
        if (found.length !== resourceIds.length) throw new ValidationError('Unidade não encontrada', { field: 'resourceIds' });
      }
      await transaction.delete(packageResources).where(and(eq(packageResources.tenantId, params.tenantId), eq(packageResources.packageId, params.packageId)));
      if (resourceIds.length > 0) {
        await transaction.insert(packageResources).values(resourceIds.map((resourceId) => ({
          tenantId: params.tenantId, packageId: params.packageId, resourceId, holdsCheckoutDay: params.links.holdsCheckoutDay,
        })));
      }
      await resyncConfirmed({ executor: transaction, tenantId: params.tenantId, packageIds: [params.packageId] });
    });
  }

  private async inConflictGuard(run: (transaction: DatabaseExecutor) => Promise<void>): Promise<void> {
    try {
      await this.database.transaction(run);
    } catch (error) {
      if (errorCodeOf(error) === EXCLUSION_VIOLATION) throw new ResourceLinksConflictError();
      if (errorCodeOf(error) === FOREIGN_KEY_VIOLATION) throw new ValidationError('A unidade tem registros vinculados e não pode ser removida.');
      throw error;
    }
  }
}

// Touching the status fires the claims trigger again with the current links.
async function resyncConfirmed(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly packageIds: readonly string[] }): Promise<void> {
  if (params.packageIds.length === 0) return;
  await params.executor.update(reservations).set({ status: sql`${reservations.status}` })
    .where(and(eq(reservations.tenantId, params.tenantId), inArray(reservations.status, [...DATE_HOLDING_STATUSES]), inArray(reservations.packageId, [...params.packageIds])));
}
