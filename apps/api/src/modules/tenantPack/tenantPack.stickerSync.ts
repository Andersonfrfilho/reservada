// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { tally, type SyncContext } from './tenantPack.types';

const IMPORT_ACTOR_IP = 'tenant-pack';

// The pack decides the welcome sticker look (e.g. the assistant's round avatar); only what it names changes.
export async function syncWelcomeSticker(context: SyncContext): Promise<void> {
  const wanted = context.pack.tenant.welcomeSticker;
  const { tenantId } = context;
  if (wanted === undefined || !tenantId) return;
  const current = await context.services.welcomeSticker.view(tenantId);
  const next = { isEnabled: wanted.isEnabled ?? current.isEnabled, sendMode: wanted.sendMode ?? current.sendMode, style: wanted.style ?? current.style };
  const isSame = next.isEnabled === current.isEnabled && next.sendMode === current.sendMode && next.style === current.style;
  tally(context, 'welcomeSticker', isSame ? 'unchanged' : 'updated');
  if (isSame || context.isDryRun) return;
  await context.services.welcomeSticker.update({ tenantId, actorId: undefined, ip: IMPORT_ACTOR_IP, ...next });
}
