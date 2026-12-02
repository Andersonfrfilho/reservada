// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { inSequence, tally, type SyncContext } from './tenantPack.types';

// Units (bookable spaces) are matched by key; a different name renames. Units missing from the pack are left alone.
export async function syncResources(context: SyncContext): Promise<void> {
  const { resourcesService } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await resourcesService.list(tenantId) : [];
  await inSequence(context.pack.tenant.resources, async (desired) => {
    const current = existing.find((item) => item.key === desired.key);
    if (current && current.name === desired.name) return tally(context, 'resources', 'unchanged');
    tally(context, 'resources', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    if (current) return resourcesService.rename({ tenantId, resourceId: current.id, name: desired.name });
    await resourcesService.create({ tenantId, name: desired.name, key: desired.key });
  });
}
