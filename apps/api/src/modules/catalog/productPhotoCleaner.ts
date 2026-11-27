// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { products } from '@adatechnology/catalog-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

// catalog-module's update accepts only a URL for `imageUrl` (no way to clear it), so taking a photo off a product writes the
// column directly, scoped to the company. Remove when the SDK accepts `imageUrl: null`.
export class ProductPhotoCleaner {
  constructor(private readonly database: Database) {}

  async clear(params: { readonly tenantId: string; readonly productId: string }): Promise<void> {
    await this.database.update(products).set({ imageUrl: null, updatedAt: new Date() })
      .where(and(eq(products.companyId, params.tenantId), eq(products.id, params.productId)));
  }
}
