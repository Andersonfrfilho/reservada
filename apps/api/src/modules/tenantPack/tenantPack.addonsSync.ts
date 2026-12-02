// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AddonInput } from '@/modules/catalog/addons.service';
import type { AddonView } from '@/shared/booking/addons';
import { ORDER_AUDIENCE, type OrderEligibility } from '@/shared/booking/orderEligibility';

import type { AddonFile } from './tenantPack.schema';
import { inSequence, tally, type SyncContext } from './tenantPack.types';

type DesiredAddon = AddonFile['addons'][number];

function eligibilityOf(desired: DesiredAddon): OrderEligibility {
  return { minimumAge: desired.minimumAge ?? undefined, audience: desired.audience ?? ORDER_AUDIENCE.EVERYONE };
}

function toInput(params: { readonly desired: DesiredAddon; readonly packageIds: readonly string[] }): AddonInput {
  const { desired } = params;
  return {
    groupName: desired.group, name: desired.name, description: desired.description, priceCents: desired.priceCents, priceNote: desired.priceNote,
    position: desired.position, isPaused: desired.isPaused,
    rules: { occasionKinds: desired.occasionKinds, categories: desired.categories, packageIds: params.packageIds, minimumNoticeDays: desired.minimumNoticeDays, items: desired.items },
    eligibility: eligibilityOf(desired),
  };
}

function isSameAddon(current: AddonView, input: AddonInput): boolean {
  return current.groupName === input.groupName && current.name === input.name && current.description === input.description && current.priceCents === input.priceCents
    && current.priceNote === input.priceNote && current.position === input.position && current.isPaused === input.isPaused && JSON.stringify(current.rules) === JSON.stringify(input.rules)
    && current.eligibility.minimumAge === input.eligibility?.minimumAge && current.eligibility.audience === input.eligibility?.audience;
}

// Add-ons are matched by name; the groups are created (with their order) the first time an add-on lands in them.
export async function syncAddons(context: SyncContext): Promise<void> {
  const { addonsService, packagesService } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await addonsService.list({ tenantId }) : [];
  const packages = tenantId ? await packagesService.list({ tenantId }) : [];
  const positionOfGroup = new Map(context.pack.addons.groups.map((group) => [group.name, group.position]));
  await inSequence(context.pack.addons.addons, async (desired) => {
    const packageIds = desired.packageNames.flatMap((name) => packages.find((item) => item.name === name)?.id ?? []);
    const input = toInput({ desired, packageIds });
    const current = existing.find((item) => item.name === desired.name);
    if (current && isSameAddon(current, input)) return tally(context, 'addons', 'unchanged');
    tally(context, 'addons', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    if (current) return addonsService.update({ tenantId, addonId: current.id, input });
    const groupPosition = positionOfGroup.get(desired.group);
    await addonsService.create({ tenantId, input, ...(groupPosition === undefined ? {} : { groupPosition }) });
  });
}
