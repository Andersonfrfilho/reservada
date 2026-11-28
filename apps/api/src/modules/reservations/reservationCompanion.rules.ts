// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ValidationError } from '@/shared/errors/AppError';
import { isBrazilianMobilePhone, parseCompanionDocument, type CompanionDocumentKind } from '@/shared/text/companionDocument';
import { normalizePhone } from '@/shared/text/formatters';

import { CHILD_SLOT_OFFSET, type Party } from '@/shared/booking/party';
import { resolveBirthDate, type Gender } from '@/shared/booking/welcome';

import type { CompanionInput, CompanionRow } from './reservationCompanion.types';
import { slotOfPosition } from './reservationCompanion.types';
import { CompanionsLimitExceededError } from './reservationCompanions.errors';

export type PartyShape = Pick<Party, 'adults' | 'children' | 'childrenAges'>;

export type PreparedCompanion = {
  readonly position: number;
  readonly name: string;
  readonly ageGroup: CompanionInput['ageGroup'];
  readonly childAge: number | null;
  readonly dietaryNotes: string;
  readonly notes: string;
  readonly gender: Gender | null;
  readonly birthDate: string | null;
  readonly documentKind: CompanionDocumentKind | null;
  readonly documentValue: string | null;
  readonly phone: string | null;
};

type FieldIssue = { readonly path: string; readonly message: string };
type StoredDocument = { readonly kind: CompanionDocumentKind; readonly value: string };

const DOCUMENT_REQUIRED_MESSAGE = 'Informe o documento (CPF ou RG)';

function resolveDocument(params: { readonly companion: CompanionInput; readonly previous: CompanionRow | undefined }): StoredDocument | string {
  const raw = params.companion.document?.trim() ?? '';
  if (raw !== '') return parseCompanionDocument(raw);
  const { previous } = params;
  if (previous?.documentKind && previous.documentValue) return { kind: previous.documentKind as CompanionDocumentKind, value: previous.documentValue };
  return DOCUMENT_REQUIRED_MESSAGE;
}

function resolvePhone(raw: string): string | undefined {
  return isBrazilianMobilePhone(raw) ? normalizePhone(raw) : undefined;
}

type Placement = { readonly position: number; readonly childAge: number | null };

// Slots of a group: adults fill 0..adults-2 (the booker is adult 1), children 0..children-1; a companion without slot takes the first free one.
function placeCompanions(params: { readonly companions: readonly CompanionInput[]; readonly party: PartyShape; readonly issues: FieldIssue[] }): Placement[] {
  const { party, issues } = params;
  const capacity = { adult: party.adults - 1, child: party.children };
  const taken = { adult: new Set<number>(), child: new Set<number>() };
  params.companions.forEach((companion) => { if (companion.slot !== undefined) taken[companion.ageGroup].add(companion.slot); });
  (['adult', 'child'] as const).forEach((group) => {
    if (params.companions.filter((companion) => companion.ageGroup === group).length > capacity[group]) throw new CompanionsLimitExceededError({ maximum: capacity[group], group });
  });
  return params.companions.map((companion, index): Placement => {
    const group = companion.ageGroup;
    let slot = companion.slot;
    if (slot === undefined) {
      slot = 0;
      while (taken[group].has(slot)) slot += 1;
      taken[group].add(slot);
    } else if (slot >= capacity[group]) {
      issues.push({ path: `companions.${index}.slot`, message: 'Esse lugar não existe nesta reserva' });
    }
    return { position: group === 'child' ? CHILD_SLOT_OFFSET + slot : slot, childAge: group === 'child' ? party.childrenAges[slot] ?? null : null };
  });
}

function prepareCompanyCompanion(params: { readonly companion: CompanionInput; readonly index: number; readonly previous: CompanionRow | undefined; readonly issues: FieldIssue[] }): Omit<PreparedCompanion, 'position' | 'childAge'> {
  const { companion, index, issues } = params;
  const document = resolveDocument({ companion, previous: params.previous });
  if (typeof document === 'string') issues.push({ path: `companions.${index}.document`, message: document });
  let phone: string | null = null;
  if (companion.ageGroup === 'adult') {
    const resolved = resolvePhone(companion.phone ?? '');
    if (resolved) phone = resolved;
    else issues.push({ path: `companions.${index}.phone`, message: 'Informe um celular com DDD' });
  }
  return { ...baseOf(companion), documentKind: typeof document === 'string' ? null : document.kind, documentValue: typeof document === 'string' ? null : document.value, phone };
}

function baseOf(companion: CompanionInput): Pick<PreparedCompanion, 'name' | 'ageGroup' | 'dietaryNotes' | 'notes' | 'gender' | 'birthDate'> {
  return { name: companion.name, ageGroup: companion.ageGroup, dietaryNotes: companion.dietaryNotes, notes: companion.notes, gender: companion.gender, birthDate: resolveBirthDate({ value: companion.birthDate, field: 'birthDate' }) };
}

// Company bookings need a document for every companion (children included) and a mobile phone for adults; personal ones keep neither.
// A child's age is the one given in the party (the booking holds it once), never the one typed on the companion.
export function prepareCompanions(params: { readonly companions: readonly CompanionInput[]; readonly isCompany: boolean; readonly existing: readonly CompanionRow[]; readonly party: PartyShape }): PreparedCompanion[] {
  const issues: FieldIssue[] = [];
  const placements = placeCompanions({ companions: params.companions, party: params.party, issues });
  const prepared = params.companions.map((companion, index): PreparedCompanion => {
    const placement = placements[index] as Placement;
    if (!params.isCompany) return { ...baseOf(companion), ...placement, documentKind: null, documentValue: null, phone: null };
    const previous = companion.id ? params.existing.find((row) => row.id === companion.id) : undefined;
    return { ...prepareCompanyCompanion({ companion, index, previous, issues }), ...placement };
  });
  if (issues.length > 0) throw new ValidationError('Confira os dados dos acompanhantes', issues);
  const positions = new Set(prepared.map((companion) => companion.position));
  if (positions.size !== prepared.length) throw new ValidationError('Dois acompanhantes ocupam o mesmo lugar', { field: 'companions' });
  return prepared.sort((first, second) => first.position - second.position);
}

export { slotOfPosition };
