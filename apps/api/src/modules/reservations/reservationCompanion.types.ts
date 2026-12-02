// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { maskBrazilianDocumentForDisplay, normalizePersonName } from '@adatechnology/document-intake';
import { z } from 'zod';

import type { reservationCompanions } from '@/infra/database/schema';
import { COMPANION_DOCUMENT_KIND, type CompanionDocumentKind } from '@/shared/text/companionDocument';
import { CHILD_SLOT_OFFSET } from '@/shared/booking/party';
import { GENDERS, type Gender } from '@/shared/booking/welcome';
import { formatPhone } from '@/shared/text/formatters';

export const COMPANION_AGE_GROUPS = ['adult', 'child'] as const;
export type CompanionAgeGroup = (typeof COMPANION_AGE_GROUPS)[number];

export { COMPANION_DOCUMENT_KIND, type CompanionDocumentKind };

export const MAXIMUM_COMPANIONS = 100;

// `id` + no `document` keeps the stored document (the views only carry it masked); `document` and `phone` only count on a company booking.
export const companionInputSchema = z.object({
  id: z.string().uuid().optional(),
  // Place among the people of the same group (adults or children); absent = the first free one.
  slot: z.number().int().min(0).max(MAXIMUM_COMPANIONS).optional(),
  name: z.string().trim().min(2, 'Informe o nome do acompanhante').max(120).transform(normalizePersonName),
  ageGroup: z.enum(COMPANION_AGE_GROUPS),
  childAge: z.number().int().min(0, 'Idade inválida').max(17, 'Criança tem até 17 anos').nullable().default(null),
  dietaryNotes: z.string().trim().max(200).default(''),
  notes: z.string().trim().max(300).default(''),
  // Optional, only for the welcome surprise; absent/null = not informed.
  gender: z.enum(GENDERS).nullish().transform((value) => value ?? null),
  // 'YYYY-MM-DD', for the welcome surprise and the minimum age of an item.
  birthDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de nascimento inválida').nullish().transform((value) => value ?? null),
  document: z.string().trim().max(30).nullish(),
  phone: z.string().trim().max(30).nullish(),
}).refine((companion) => companion.ageGroup === 'child' || companion.childAge === null, { message: 'A idade só vale para criança', path: ['childAge'] });

export const replaceCompanionsSchema = z.object({ companions: z.array(companionInputSchema).max(MAXIMUM_COMPANIONS) });

export type CompanionInput = z.output<typeof companionInputSchema>;

export type CompanionRow = typeof reservationCompanions.$inferSelect;

export type CompanionView = {
  readonly id: string;
  readonly name: string;
  readonly ageGroup: CompanionAgeGroup;
  readonly slot: number;
  readonly childAge: number | null;
  readonly dietaryNotes: string;
  readonly notes: string;
  readonly gender: Gender | null;
  readonly birthDate: string | null;
  readonly documentKind: CompanionDocumentKind | null;
  // Never the whole document: last characters only (the staff and the guest see the same).
  readonly documentMasked: string | null;
  readonly phone: string | null;
  readonly phoneFormatted: string | null;
};

const RG_MINIMUM_VISIBLE = 2;
const DOCUMENT_MAXIMUM_VISIBLE = 4;
const RG_VISIBLE_DIVISOR = 3;

export function maskCompanionDocument(params: { readonly kind: CompanionDocumentKind; readonly value: string }): string {
  if (params.kind !== COMPANION_DOCUMENT_KIND.RG) return maskBrazilianDocumentForDisplay(params.value);
  const visibleCharacters = Math.min(DOCUMENT_MAXIMUM_VISIBLE, Math.max(RG_MINIMUM_VISIBLE, Math.floor(params.value.length / RG_VISIBLE_DIVISOR)));
  return maskBrazilianDocumentForDisplay(params.value, { visibleCharacters });
}

export function slotOfPosition(row: Pick<CompanionRow, 'ageGroup' | 'position'>): number {
  return row.ageGroup === 'child' ? row.position - CHILD_SLOT_OFFSET : row.position;
}

export function toCompanionView(row: CompanionRow): CompanionView {
  const documentKind = row.documentKind as CompanionDocumentKind | null;
  return {
    id: row.id, name: row.name, ageGroup: row.ageGroup as CompanionAgeGroup, slot: slotOfPosition(row), childAge: row.childAge, dietaryNotes: row.dietaryNotes, notes: row.notes, gender: row.gender as Gender | null, birthDate: row.birthDate,
    documentKind,
    documentMasked: documentKind && row.documentValue ? maskCompanionDocument({ kind: documentKind, value: row.documentValue }) : null,
    phone: row.phone, phoneFormatted: row.phone ? formatPhone(row.phone) : null,
  };
}
