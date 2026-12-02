// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { AddonsService } from '@/modules/catalog/addons.service';
import type { Database } from '@/infra/database/connection';
import { isAddonApplicable, MAXIMUM_ADDONS_PER_RESERVATION, type AddonView } from '@/shared/booking/addons';
import { evaluateOrderEligibility } from '@/shared/booking/orderEligibility';
import { BirthDateRequiredError, MinimumAgeNotMetError, ValidationError } from '@/shared/errors/AppError';

import type { AddonChange } from './reservationAddons.queries';

export type AddonChoice = {
  readonly database: Database;
  readonly tenantId: string;
  readonly addonIds: readonly string[];
  readonly kind: string;
  readonly packageId: string | null;
  readonly occasionKind: string | null;
  // Whoever books: a minimum-age add-on needs the birth date, checked on the arrival day.
  readonly orderer?: { readonly birthDate: string | null | undefined; readonly onDate: string } | undefined;
};

// The extras are company data: an id that does not exist, is paused, or does not cover this kind/package/occasion is a 400 (never silently dropped).
export async function resolveChosenAddons(choice: AddonChoice): Promise<AddonView[]> {
  const ids = [...new Set(choice.addonIds)];
  if (ids.length === 0) return [];
  if (ids.length > MAXIMUM_ADDONS_PER_RESERVATION) throw new ValidationError('Opcionais demais para uma reserva', { field: 'addonIds' });
  const available = await new AddonsService(createReservadaCatalogModule(choice.database)).list({ tenantId: choice.tenantId, onlyActive: true });
  return ids.map((id) => {
    const addon = available.find((candidate) => candidate.id === id);
    if (!addon || !isAddonApplicable(addon, { category: choice.kind, packageId: choice.packageId, occasionKind: choice.occasionKind })) {
      throw new ValidationError('Um dos opcionais não está disponível para esta reserva', { field: 'addonIds' });
    }
    assertOrdererOldEnough({ addon, orderer: choice.orderer });
    return addon;
  });
}

function assertOrdererOldEnough(params: { readonly addon: AddonView; readonly orderer: AddonChoice['orderer'] }): void {
  const { eligibility } = params.addon;
  if (eligibility.minimumAge === undefined || !params.orderer) return;
  const result = evaluateOrderEligibility({ eligibility, birthDate: params.orderer.birthDate, onDate: params.orderer.onDate, hasActiveStay: true });
  if (result === 'birth-date-missing') throw new BirthDateRequiredError(eligibility.minimumAge);
  if (result === 'too-young') throw new MinimumAgeNotMetError(eligibility.minimumAge);
}

// For an existing reservation: an add-on it already has stays even if it was paused since (or deleted), but must still fit its occasion;
// only the new ones must be active and apply today.
export async function resolveAddonChange(choice: AddonChoice & { readonly storedIds: readonly string[] }): Promise<AddonChange> {
  const ids = [...new Set(choice.addonIds)];
  const stored = new Set(choice.storedIds);
  const kept = ids.filter((id) => stored.has(id));
  if (kept.length > 0) {
    const everything = await new AddonsService(createReservadaCatalogModule(choice.database)).list({ tenantId: choice.tenantId });
    const target = { category: choice.kind, packageId: choice.packageId, occasionKind: choice.occasionKind };
    for (const id of kept) {
      const addon = everything.find((candidate) => candidate.id === id);
      if (addon && !isAddonApplicable({ rules: addon.rules }, target)) throw new ValidationError('Um dos opcionais não está disponível para esta reserva', { field: 'addonIds' });
    }
  }
  return { keptIds: kept, added: await resolveChosenAddons({ ...choice, addonIds: ids.filter((id) => !stored.has(id)) }) };
}
