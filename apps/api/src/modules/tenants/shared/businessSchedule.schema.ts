// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { isValidIsoDate } from '@/shared/time/dates';

import { findIntervalProblem } from './businessSchedule';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAXIMUM_INTERVALS_PER_DAY = 6;
const MAXIMUM_EXCEPTIONS = 366;

const timeSchema = z.string().regex(TIME_PATTERN, 'Horário inválido (use HH:MM)');
export const businessIntervalSchema = z.object({ opensAt: timeSchema, closesAt: timeSchema });

export const businessEntriesSchema = z.array(businessIntervalSchema.extend({ weekday: z.number().int().min(0).max(6) }))
  .max(7 * MAXIMUM_INTERVALS_PER_DAY)
  .superRefine((entries, context) => {
    for (let weekday = 0; weekday <= 6; weekday += 1) {
      const indexes = entries.flatMap((entry, index) => (entry.weekday === weekday ? [index] : []));
      if (indexes.length > MAXIMUM_INTERVALS_PER_DAY) context.addIssue({ code: 'custom', message: 'No máximo 6 horários por dia', path: [indexes[MAXIMUM_INTERVALS_PER_DAY] ?? 0] });
      const day = indexes.map((index) => entries[index]).filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);
      const problem = findIntervalProblem(day);
      if (problem) context.addIssue({ code: 'custom', message: problem, path: [indexes[0] ?? 0, 'closesAt'] });
    }
  });

export const businessExceptionSchema = z.object({
  date: z.string().refine(isValidIsoDate, 'Data inválida'),
  kind: z.enum(['closed', 'special']),
  label: z.string().trim().max(60).default(''),
  intervals: z.array(businessIntervalSchema).max(MAXIMUM_INTERVALS_PER_DAY).default([]),
}).superRefine((exception, context) => {
  if (exception.kind === 'closed') return;
  if (exception.intervals.length === 0) { context.addIssue({ code: 'custom', message: 'Informe ao menos um horário', path: ['intervals'] }); return; }
  const problem = findIntervalProblem(exception.intervals);
  if (problem) context.addIssue({ code: 'custom', message: problem, path: ['intervals'] });
}).transform((exception) => ({ ...exception, intervals: exception.kind === 'closed' ? [] : exception.intervals }));

export const businessExceptionsSchema = z.array(businessExceptionSchema).max(MAXIMUM_EXCEPTIONS).superRefine((exceptions, context) => {
  const seen = new Set<string>();
  exceptions.forEach((exception, index) => {
    if (seen.has(exception.date)) context.addIssue({ code: 'custom', message: 'Essa data já tem uma exceção', path: [index, 'date'] });
    seen.add(exception.date);
  });
});
