// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { packages } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';

export type PackageCategory = 'lodging' | 'event';

export type PackageInput = {
  readonly category: PackageCategory;
  readonly name: string;
  readonly priceCents: number | null;
  readonly priceNote: string;
  readonly includes: string;
  readonly capacity: string;
  readonly notes: string;
  readonly position: number;
  readonly isPaused: boolean;
};

export type PackageView = PackageInput & { readonly id: string };

export type ListPackagesParams = {
  readonly tenantId: string;
  readonly onlyActive?: boolean;
  readonly category?: PackageCategory;
};

export class PackagesService {
  constructor(private readonly database: Database) {}

  async list(params: ListPackagesParams): Promise<PackageView[]> {
    const conditions = [eq(packages.tenantId, params.tenantId)];
    if (params.onlyActive) conditions.push(eq(packages.isPaused, false));
    if (params.category) conditions.push(eq(packages.category, params.category));
    const rows = await this.database.select().from(packages).where(and(...conditions))
      .orderBy(asc(packages.category), asc(packages.position), asc(packages.name));
    return rows.map(toView);
  }

  async findById(params: { readonly tenantId: string; readonly packageId: string }): Promise<PackageView> {
    const [row] = await this.database.select().from(packages)
      .where(and(eq(packages.tenantId, params.tenantId), eq(packages.id, params.packageId)));
    if (!row) throw new NotFoundError('Pacote');
    return toView(row);
  }

  async create(params: ActorParams & { readonly input: PackageInput }): Promise<PackageView> {
    const [row] = await this.database.insert(packages).values({ tenantId: params.tenantId, ...params.input }).returning();
    if (!row) throw new NotFoundError('Pacote');
    return toView(row);
  }

  async update(params: ActorParams & { readonly packageId: string; readonly input: PackageInput }): Promise<PackageView> {
    const current = await this.findById(params);
    const [row] = await this.database.update(packages).set({ ...params.input, updatedAt: new Date() })
      .where(and(eq(packages.tenantId, params.tenantId), eq(packages.id, params.packageId))).returning();
    if (!row) throw new NotFoundError('Pacote');
    if (current.priceCents !== params.input.priceCents) {
      await recordAudit({
        executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
        action: AUDIT_ACTION.PACKAGE_PRICE_CHANGED, targetKind: 'package', targetId: row.id,
        metadata: { from: current.priceCents, to: params.input.priceCents },
      });
    }
    return toView(row);
  }

  async remove(params: { readonly tenantId: string; readonly packageId: string }): Promise<void> {
    const deleted = await this.database.delete(packages)
      .where(and(eq(packages.tenantId, params.tenantId), eq(packages.id, params.packageId))).returning({ id: packages.id });
    if (deleted.length === 0) throw new NotFoundError('Pacote');
  }
}

function toView(row: typeof packages.$inferSelect): PackageView {
  return {
    id: row.id,
    category: row.category as PackageCategory,
    name: row.name,
    priceCents: row.priceCents,
    priceNote: row.priceNote,
    includes: row.includes,
    capacity: row.capacity,
    notes: row.notes,
    position: row.position,
    isPaused: row.isPaused,
  };
}
