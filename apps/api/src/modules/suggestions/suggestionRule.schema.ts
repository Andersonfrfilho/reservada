// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import {
  AGE_SUBJECT, MAXIMUM_SUGGESTION_NAME, MAXIMUM_SUGGESTION_NOTE, PARTY_SHAPES, SUGGESTION_ACTION, SUGGESTION_ACTIONS, SUGGESTION_KINDS, type SuggestionConditions,
} from '@/shared/booking/profileSuggestions';
import { GENDERS, OCCASION_KINDS } from '@/shared/booking/welcome';
import { ZODIAC_SIGNS } from '@/shared/booking/zodiac';

const MAXIMUM_AGE = 120;
const age = z.number().int().min(0).max(MAXIMUM_AGE);

export const suggestionConditionsSchema = z.object({
  age: z.object({ subject: z.enum([AGE_SUBJECT.BOOKER, AGE_SUBJECT.ANY_COMPANION]), min: age.optional(), max: age.optional() })
    .refine((value) => value.min === undefined || value.max === undefined || value.min <= value.max, 'A idade mínima não pode passar da máxima').optional(),
  birthdayDuringStay: z.boolean().optional(),
  signs: z.array(z.enum(ZODIAC_SIGNS)).max(12).optional(),
  occasionKinds: z.array(z.enum(OCCASION_KINDS)).max(OCCASION_KINDS.length).optional(),
  genders: z.array(z.enum(GENDERS)).max(GENDERS.length).optional(),
  partyShapes: z.array(z.enum(PARTY_SHAPES)).max(PARTY_SHAPES.length).optional(),
  kinds: z.array(z.enum(SUGGESTION_KINDS)).max(SUGGESTION_KINDS.length).optional(),
  packageIds: z.array(z.string().uuid()).max(100).optional(),
  months: z.array(z.number().int().min(1).max(12)).max(12).optional(),
}).strict();

export const suggestionRuleBodySchema = z.object({
  name: z.string().trim().min(2, 'Dê um nome à regra').max(MAXIMUM_SUGGESTION_NAME),
  conditions: suggestionConditionsSchema.default({}).transform((conditions) => normalizeConditions(conditions)),
  actionKind: z.enum(SUGGESTION_ACTIONS),
  actionRef: z.string().uuid().nullable().default(null),
  note: z.string().trim().max(MAXIMUM_SUGGESTION_NOTE, `Até ${MAXIMUM_SUGGESTION_NOTE} caracteres`).default(''),
  showToGuest: z.boolean().default(false),
  isActive: z.boolean().default(true),
}).superRefine((value, context) => {
  if (value.actionKind === SUGGESTION_ACTION.NOTE) {
    if (value.note === '') context.addIssue({ code: 'custom', path: ['note'], message: 'Escreva o texto da sugestão' });
    if (value.showToGuest) context.addIssue({ code: 'custom', path: ['showToGuest'], message: 'Anotação da equipe não é mostrada ao hóspede' });
  } else if (value.actionRef === null) {
    context.addIssue({ code: 'custom', path: ['actionRef'], message: value.actionKind === SUGGESTION_ACTION.ADDON ? 'Escolha o opcional' : 'Escolha a campanha' });
  }
});

export type SuggestionRuleBody = z.output<typeof suggestionRuleBodySchema>;

export const suggestionOrderSchema = z.object({ ids: z.array(z.string().uuid()).max(200) });

// Drops empty lists and undefined keys so equal rules compare equal (the pack sync relies on it).
export function normalizeConditions(conditions: SuggestionConditions): SuggestionConditions {
  const entries = Object.entries(conditions).filter(([, value]) => value !== undefined && value !== false && !(Array.isArray(value) && value.length === 0));
  return Object.fromEntries(entries) as SuggestionConditions;
}
