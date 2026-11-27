// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { reservationCompanions } from '@/infra/database/schema';

export const COMPANION_AGE_GROUPS = ['adult', 'child'] as const;
export type CompanionAgeGroup = (typeof COMPANION_AGE_GROUPS)[number];

export const MAXIMUM_COMPANIONS = 100;

// Adding a field (document, birth date…) is additive: one column, one line here, one in the view.
export const companionInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do acompanhante').max(120),
  ageGroup: z.enum(COMPANION_AGE_GROUPS),
  childAge: z.number().int().min(0, 'Idade inválida').max(17, 'Criança tem até 17 anos').nullable().default(null),
  dietaryNotes: z.string().trim().max(200).default(''),
  notes: z.string().trim().max(300).default(''),
}).refine((companion) => companion.ageGroup === 'child' || companion.childAge === null, { message: 'A idade só vale para criança', path: ['childAge'] });

export const replaceCompanionsSchema = z.object({ companions: z.array(companionInputSchema).max(MAXIMUM_COMPANIONS) });

export type CompanionInput = z.output<typeof companionInputSchema>;

export type CompanionView = {
  readonly id: string;
  readonly name: string;
  readonly ageGroup: CompanionAgeGroup;
  readonly childAge: number | null;
  readonly dietaryNotes: string;
  readonly notes: string;
};

export type CompanionRow = typeof reservationCompanions.$inferSelect;

export function toCompanionView(row: CompanionRow): CompanionView {
  return { id: row.id, name: row.name, ageGroup: row.ageGroup as CompanionAgeGroup, childAge: row.childAge, dietaryNotes: row.dietaryNotes, notes: row.notes };
}
