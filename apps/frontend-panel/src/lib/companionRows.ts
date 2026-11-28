// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Companion, CompanionAgeGroup, CompanionInput } from '@/api/types';

import { isBrazilianMobilePhone, normalizePersonName, parseCompanionDocument } from './brazilianDocuments';
import { maskPhone, stripCountryCode } from './phoneMask';
import type { PartyDraft } from './party';
import type { Gender } from './welcome';

// One person of the party besides the booker: a place of its own (adult 1, 2… / child 1, 2…), filled or not.
export type CompanionRow = {
  key: number; id?: string; slot: number; ageGroup: CompanionAgeGroup; childAge: string; name: string; dietaryNotes: string; notes: string; gender: Gender | ''; birthDate: string;
  // Stored document (only masked) and what the person types to replace it, or to fill it when there is none.
  storedDocumentMasked: string | null; document: string; isReplacingDocument: boolean; phone: string;
};
export type RowErrors = { name?: string; document?: string; phone?: string };

const CHILD_KEY_OFFSET = 1000;

export function rowKey(params: { ageGroup: CompanionAgeGroup; slot: number }): number {
  return (params.ageGroup === 'child' ? CHILD_KEY_OFFSET : 0) + params.slot + 1;
}

export function toRow(companion: Companion): CompanionRow {
  return {
    key: rowKey(companion), id: companion.id, slot: companion.slot, ageGroup: companion.ageGroup, childAge: companion.childAge === null ? '' : String(companion.childAge),
    name: companion.name, dietaryNotes: companion.dietaryNotes, notes: companion.notes, gender: companion.gender ?? '', birthDate: companion.birthDate ?? '', storedDocumentMasked: companion.documentMasked, document: '', isReplacingDocument: false,
    phone: companion.phone ? maskPhone(stripCountryCode(companion.phone)) : '',
  };
}

function emptyRow(params: { ageGroup: CompanionAgeGroup; slot: number }): CompanionRow {
  return { key: rowKey(params), slot: params.slot, ageGroup: params.ageGroup, childAge: '', name: '', dietaryNotes: '', notes: '', gender: '', birthDate: '', storedDocumentMasked: null, document: '', isReplacingDocument: false, phone: '' };
}

export function isRowEmpty(row: CompanionRow): boolean {
  return row.id === undefined && [row.name, row.dietaryNotes, row.notes, row.document, row.phone].every((text) => text.trim() === '');
}

// One row per place of the party (adults − 1 and children), keeping what was typed; a child's age comes from the party.
export function buildRows(params: { party: PartyDraft; current: readonly CompanionRow[] }): CompanionRow[] {
  const byKey = new Map(params.current.map((row) => [row.key, row]));
  const adults = Array.from({ length: params.party.adults - 1 }, (_unused, slot) => byKey.get(rowKey({ ageGroup: 'adult', slot })) ?? emptyRow({ ageGroup: 'adult', slot }));
  const children = Array.from({ length: params.party.children }, (_unused, slot) => ({
    ...(byKey.get(rowKey({ ageGroup: 'child', slot })) ?? emptyRow({ ageGroup: 'child', slot })), childAge: params.party.ages[slot] ?? '',
  }));
  return [...adults, ...children];
}

export function validateRow(params: { row: CompanionRow; isCompany: boolean }): RowErrors {
  const { row } = params;
  const errors: RowErrors = {};
  if (!params.isCompany && isRowEmpty(row)) return errors;
  if (row.name.trim().length < 2) errors.name = 'Informe o nome.';
  if (!params.isCompany) return errors;
  if (row.storedDocumentMasked === null || row.isReplacingDocument) {
    const parsed = row.document.trim() === '' ? 'Informe o documento (CPF ou RG).' : parseCompanionDocument(row.document);
    if (typeof parsed === 'string') errors.document = parsed;
  }
  if (row.ageGroup === 'adult' && !isBrazilianMobilePhone(row.phone)) errors.phone = 'Informe um celular com DDD.';
  return errors;
}

export function validateRows(params: { rows: readonly CompanionRow[]; isCompany: boolean }): Record<number, RowErrors> {
  const found: Record<number, RowErrors> = {};
  for (const row of params.rows) {
    const errors = validateRow({ row, isCompany: params.isCompany });
    if (Object.keys(errors).length > 0) found[row.key] = errors;
  }
  return found;
}

// Filled places only (a company booking needs every one, and the check above already refused the empty ones).
export function toInputs(params: { rows: readonly CompanionRow[]; isCompany: boolean }): CompanionInput[] {
  return params.rows.filter((row) => params.isCompany || !isRowEmpty(row)).map((row) => {
    const base = {
      slot: row.slot, name: normalizePersonName(row.name), ageGroup: row.ageGroup, childAge: row.ageGroup === 'child' && row.childAge !== '' ? Number(row.childAge) : null,
      dietaryNotes: row.dietaryNotes.trim(), notes: row.notes.trim(), gender: row.gender === '' ? null : row.gender, birthDate: row.birthDate === '' ? null : row.birthDate,
    };
    if (!params.isCompany) return { ...base, ...(row.id ? { id: row.id } : {}) };
    const hasNewDocument = row.storedDocumentMasked === null || row.isReplacingDocument;
    return { ...base, ...(row.id ? { id: row.id } : {}), ...(hasNewDocument ? { document: row.document } : {}), ...(row.ageGroup === 'adult' ? { phone: row.phone } : {}) };
  });
}
