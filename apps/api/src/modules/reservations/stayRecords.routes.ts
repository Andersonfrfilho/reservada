// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { StayRecordsService } from './stayRecords.service';
import { STAY_RECORD_KINDS, STAY_RECORD_NOTE_MAXIMUM } from './stayRecords.types';

const TAG = 'Reservas';
const recordSchema = z.object({ kind: z.enum(STAY_RECORD_KINDS), isDocumentChecked: z.boolean().default(false), note: z.string().trim().max(STAY_RECORD_NOTE_MAXIMUM).default('') });

export function buildStayRecordsRoutes({ stayRecords }: { readonly stayRecords: StayRecordsService }): RouteDefinition[] {
  const permission = PERMISSION.RESERVATIONS_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/stay-records', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Entrada e saída registradas da reserva',
      handler: async (context) => ({ data: await stayRecords.list({ tenantId: actorOf(context).tenantId, reservationId: context.params['id'] ?? '' }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/stay-records', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Registrar a entrada (com o documento conferido) ou a saída do hóspede', bodySchema: recordSchema,
      handler: async (context) => ({ status: 201, data: await stayRecords.record({ actor: actorOf(context), reservationId: context.params['id'] ?? '', ...context.body }) }),
    }),
  ];
}
