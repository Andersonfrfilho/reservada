// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { normalizePersonName } from '@adatechnology/document-intake';

import { VISIT_OCCASIONS, VISIT_OCCASION, VISIT_STATUS } from './visits.constant';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value);

export const visitRequestSchema = z.object({
  guestName: z.string().trim().min(2, 'Informe o nome').max(120).transform(normalizePersonName),
  guestPhone: z.string().trim().min(8, 'Informe o telefone com DDD').max(30),
  eventDate: z.string().regex(DATE_PATTERN, 'Data inválida'),
  guests: z.number().int().min(1, 'Informe quantas pessoas').max(2000),
  occasionKind: z.enum(VISIT_OCCASIONS),
  occasionNote: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  visitDate: z.preprocess(emptyToUndefined, z.string().regex(DATE_PATTERN, 'Data inválida').optional()),
  visitTime: z.preprocess(emptyToUndefined, z.string().regex(TIME_PATTERN, 'Horário inválido').optional()),
  message: z.string().trim().max(1000).default(''),
  acceptsPrivacy: z.literal(true, { message: 'É preciso aceitar o uso dos dados para enviar o pedido' }),
}).refine((value) => value.occasionKind !== VISIT_OCCASION.OTHER || (value.occasionNote ?? '') !== '', { message: 'Conte qual é a ocasião', path: ['occasionNote'] });
export type VisitRequestBody = z.output<typeof visitRequestSchema>;

export const visitStatusSchema = z.object({
  status: z.enum([VISIT_STATUS.CONFIRMED, VISIT_STATUS.DECLINED]),
  statusNote: z.string().trim().max(500).default(''),
});
