// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { inSequence, tally, type SyncContext } from './tenantPack.types';

// Links are matched by their base title and only created: once imported, the panel owns them (order, on/off, address).
export async function syncLinks(context: SyncContext): Promise<void> {
  const { linkHub } = context.services;
  const { tenantId } = context;
  if (context.pack.links.length === 0) return;
  const existing = tenantId ? await linkHub.useCases.listLinks.execute({ companyId: tenantId }) : [];
  const titles = new Set(existing.map((link) => link.title.toLowerCase()));
  await inSequence(context.pack.links, async (link) => {
    if (titles.has(link.title.toLowerCase())) return tally(context, 'links', 'unchanged');
    tally(context, 'links', 'created');
    if (context.isDryRun || !tenantId) return;
    await linkHub.useCases.createLink.execute({ companyId: tenantId, input: link });
  });
}
