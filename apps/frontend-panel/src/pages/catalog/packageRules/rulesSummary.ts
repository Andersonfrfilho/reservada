// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describeSchedule, describeWeekdays, lowestPriceCents, profileGuestLimit } from '../../../../../api/src/shared/booking/packageBookingRules';
import type { BookableUnit, PackageRulesDraft, RulesPackage } from '@/api/packageRulesApi';
import { formatCents } from '@/lib/format';

const WEEKEND_START = 5;

function describeStart(params: { readonly draft: PackageRulesDraft; readonly category: RulesPackage['category'] }): string {
  const { booking } = params.draft.details;
  const length = params.category === 'lodging' ? booking.nights : booking.eventDays;
  if (booking.startWeekdays.length === 1 && booking.startWeekdays[0] === WEEKEND_START && length !== null && length >= 2) return 'Só fim de semana';
  if (booking.startWeekdays.length === 0 || booking.startWeekdays.length === 7) return 'Qualquer dia';
  return `Só ${describeWeekdays(booking.startWeekdays)}`;
}

function describeGuests(draft: PackageRulesDraft): string {
  const { minGuests } = draft.details.booking;
  const maxGuests = draft.details.booking.maxGuests ?? profileGuestLimit(draft.details.pricing) ?? null;
  if (minGuests !== null && maxGuests !== null) return `${minGuests} a ${maxGuests} pessoas`;
  if (maxGuests !== null) return `até ${maxGuests} pessoas`;
  return minGuests !== null ? `mínimo de ${minGuests} pessoas` : '';
}

function describePrice(params: { readonly draft: PackageRulesDraft; readonly basePriceCents: number | null }): string {
  const { pricing } = params.draft.details;
  const lowest = lowestPriceCents({ pricing, basePriceCents: params.basePriceCents });
  if (lowest === null) return 'valor sob consulta';
  if (pricing.mode === 'profile') return `${pricing.profiles.length} perfis${pricing.profiles.every((profile) => profile.match !== undefined) ? ' por composição' : ''}, a partir de ${formatCents(lowest)}`;
  if (pricing.mode === 'weekday') return `preço por dia, a partir de ${formatCents(lowest)}`;
  return formatCents(lowest);
}

// Plain-language line of what the rules do: "Só fim de semana · Sexta 10h → domingo 18h · até 8 pessoas · bloqueia: Casa".
export function summarizeRules(params: {
  readonly item: RulesPackage; readonly draft: PackageRulesDraft; readonly units: readonly BookableUnit[]; readonly packages: readonly RulesPackage[];
}): string {
  const { item, draft } = params;
  const unitNames = params.units.filter((unit) => draft.resourceIds.includes(unit.id)).map((unit) => unit.name);
  const parts = [
    describeStart({ draft, category: item.category }),
    describeSchedule({ rules: draft.details.booking, kind: item.category }),
    describeGuests(draft),
    draft.details.booking.parkingSpots !== null ? `${draft.details.booking.parkingSpots} vagas` : '',
    describePrice({ draft, basePriceCents: item.priceCents }),
    unitNames.length > 0 ? `bloqueia: ${unitNames.join(', ')}` : 'bloqueia só ele mesmo',
  ];
  return parts.filter(Boolean).join(' · ');
}

// Other packages that share a unit with this one: a confirmed booking of either holds the other on the same days.
export function sharingPackages(params: { readonly item: RulesPackage; readonly resourceIds: readonly string[]; readonly packages: readonly RulesPackage[] }): RulesPackage[] {
  return params.packages.filter((other) => other.id !== params.item.id && other.resourceIds.some((id) => params.resourceIds.includes(id)));
}
