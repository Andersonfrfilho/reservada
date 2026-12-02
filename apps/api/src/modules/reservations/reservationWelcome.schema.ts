// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { GENDERS, MAXIMUM_LOVES_NOTE, MAXIMUM_OCCASION_NOTE, OCCASION_KINDS } from '@/shared/booking/welcome';

const BIRTH_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Babies: months of a child under 1 year (parallel to childrenAges) and the cribs the house puts.
export const babyFields = {
  childrenMonths: z.array(z.number().int().min(1, 'Meses inválidos').max(11, 'Até 11 meses').nullable()).max(1000).optional(),
  cribsNeeded: z.number().int().min(0).max(1000).optional(),
};

// Welcome surprise: every field optional, null/absent = not informed.
export const welcomeFields = {
  bookerGender: z.enum(GENDERS).nullable().optional(),
  // 'YYYY-MM-DD'; the calendar, future and age checks are resolveBirthDate.
  bookerBirthDate: z.string().regex(BIRTH_DATE_PATTERN, 'Data de nascimento inválida').nullable().optional(),
  occasionKind: z.enum(OCCASION_KINDS).nullable().optional(),
  occasionNote: z.string().trim().max(MAXIMUM_OCCASION_NOTE, `Até ${MAXIMUM_OCCASION_NOTE} caracteres`).nullable().optional(),
  occasionDate: z.string().regex(DATE_PATTERN, 'Data inválida').nullable().optional(),
  lovesNote: z.string().trim().max(MAXIMUM_LOVES_NOTE, `Até ${MAXIMUM_LOVES_NOTE} caracteres`).nullable().optional(),
  addonIds: z.array(z.string().uuid()).max(20).optional(),
};

export const welcomeUpdateSchema = z.object(welcomeFields);

// The guest area also carries the personalised-offers opt-in (never the staff screens: staff cannot consent for a guest).
export const guestWelcomeUpdateSchema = welcomeUpdateSchema.extend({ offersConsent: z.boolean().optional() });
