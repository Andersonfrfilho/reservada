// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ValidationError } from '@/shared/errors/AppError';
import { isBrazilianMobilePhone, parseCompanionDocument, type CompanionDocumentKind } from '@/shared/text/companionDocument';
import { normalizePhone } from '@/shared/text/formatters';

import type { CompanionInput, CompanionRow } from './reservationCompanion.types';

export type PreparedCompanion = {
  readonly name: string;
  readonly ageGroup: CompanionInput['ageGroup'];
  readonly childAge: number | null;
  readonly dietaryNotes: string;
  readonly notes: string;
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

function prepareCompanyCompanion(params: { readonly companion: CompanionInput; readonly index: number; readonly previous: CompanionRow | undefined; readonly issues: FieldIssue[] }): PreparedCompanion {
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

function baseOf(companion: CompanionInput): Pick<PreparedCompanion, 'name' | 'ageGroup' | 'childAge' | 'dietaryNotes' | 'notes'> {
  return { name: companion.name, ageGroup: companion.ageGroup, childAge: companion.childAge, dietaryNotes: companion.dietaryNotes, notes: companion.notes };
}

// Company bookings need a document for every companion (children included) and a mobile phone for adults; personal ones keep neither.
export function prepareCompanions(params: { readonly companions: readonly CompanionInput[]; readonly isCompany: boolean; readonly existing: readonly CompanionRow[] }): PreparedCompanion[] {
  const issues: FieldIssue[] = [];
  const prepared = params.companions.map((companion, index): PreparedCompanion => {
    if (!params.isCompany) return { ...baseOf(companion), documentKind: null, documentValue: null, phone: null };
    const previous = companion.id ? params.existing.find((row) => row.id === companion.id) : undefined;
    return prepareCompanyCompanion({ companion, index, previous, issues });
  });
  if (issues.length > 0) throw new ValidationError('Confira os dados dos acompanhantes', issues);
  return prepared;
}
