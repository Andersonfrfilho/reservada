// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

// The same signal the database triggers drop, for what no trigger can see (the package's price and rules live in the catalog module's own schema).
export async function requestChannelPush(params: { readonly database: Database; readonly tenantId: string }): Promise<void> {
  await params.database.execute(sql`
    INSERT INTO channel_push_signals (tenant_id)
    SELECT ${params.tenantId}::uuid
    WHERE EXISTS (SELECT 1 FROM channel_connections WHERE tenant_id = ${params.tenantId}::uuid)
      AND NOT EXISTS (SELECT 1 FROM channel_push_signals WHERE tenant_id = ${params.tenantId}::uuid)`);
}
