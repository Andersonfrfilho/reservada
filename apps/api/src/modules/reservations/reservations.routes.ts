// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import type { ConversationsService } from '@/modules/conversations/conversations.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { describeIsoDate } from '@/shared/time/dates';

import { RESERVATION_CHANNELS, RESERVATION_STATUSES, type ReservationView } from './reservation.types';
import type { ReservationsService } from './reservations.service';

const TAG = 'Reservas';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const reservationFields = {
  kind: z.enum(['lodging', 'event']),
  packageId: z.string().uuid().nullable(),
  guestName: z.string().trim().min(2, 'Informe o nome').max(120),
  guestPhone: z.string().trim().min(8, 'Informe o telefone com DDD').max(30),
  guestEmail: z.string().trim().email('E-mail inválido').max(200).nullable(),
  checkIn: z.string().regex(DATE_PATTERN, 'Data inválida'),
  checkOut: z.string().regex(DATE_PATTERN, 'Data inválida').nullable(),
  guests: z.number().int().min(1, 'Informe quantas pessoas').max(1000),
  notes: z.string().trim().max(1000),
};

export const reservationInputSchema = z.object({
  ...reservationFields,
  packageId: reservationFields.packageId.default(null),
  guestEmail: reservationFields.guestEmail.default(null),
  checkOut: reservationFields.checkOut.default(null),
  notes: reservationFields.notes.default(''),
});

const reservationPatchSchema = z.object(reservationFields).partial();

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function describeDates(reservation: ReservationView): string {
  return reservation.checkOut ? `${describeIsoDate(reservation.checkIn)} a ${describeIsoDate(reservation.checkOut)}` : describeIsoDate(reservation.checkIn);
}

export function suggestReply(params: { readonly reservation: ReservationView; readonly tenantName: string }): string {
  const { reservation, tenantName } = params;
  const name = firstName(reservation.guestName);
  const dates = describeDates(reservation);
  switch (reservation.status) {
    case 'confirmed':
      return `Oi, ${name}! 🎉 Sua reserva *${reservation.code}* para ${dates} está *confirmada*. Estamos te esperando com muito carinho no ${tenantName}! Qualquer dúvida, é só chamar por aqui.`;
    case 'refused':
      return `Oi, ${name}. Infelizmente não temos disponibilidade para ${dates} 😕 Se quiser, posso te sugerir outras datas. É só me dizer!`;
    case 'cancelled':
      return `Oi, ${name}. Sua reserva *${reservation.code}* para ${dates} foi cancelada. Se precisar de algo, estamos por aqui. 💚`;
    case 'pending':
      return `Oi, ${name}! Recebemos seu pedido de reserva *${reservation.code}* para ${dates} 🌿 Estamos conferindo a disponibilidade e já te respondemos.`;
  }
}

export type ReservationsRoutesDependencies = {
  readonly reservationsService: ReservationsService;
  readonly conversationsService: ConversationsService;
  readonly tenantsService: TenantsService;
};

export function buildReservationsRoutes(dependencies: ReservationsRoutesDependencies): RouteDefinition[] {
  const { reservationsService, conversationsService, tenantsService } = dependencies;
  const permission = PERMISSION.RESERVATIONS_MANAGE;
  const reservationId = (params: Readonly<Record<string, string>>): string => params['id'] ?? '';
  return [
    defineRoute({
      method: 'GET', path: '/v1/reservations', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Listar reservas',
      querySchema: z.object({
        status: z.enum(RESERVATION_STATUSES).optional(), channel: z.enum(RESERVATION_CHANNELS).optional(), search: z.string().max(100).optional(),
        page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(20),
      }),
      handler: async (context) => {
        const { items, total } = await reservationsService.list({ tenantId: actorOf(context).tenantId, ...context.query });
        return { data: items, pagination: { total, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Detalhe da reserva',
      handler: async (context) => ({ data: await reservationsService.findById({ tenantId: actorOf(context).tenantId, reservationId: reservationId(context.params) }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/reservations', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Criar reserva pelo painel',
      bodySchema: reservationInputSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        return { status: 201, data: await reservationsService.create({ tenantId: actor.tenantId, channel: 'panel', input: context.body, createdByStaffId: actor.actorId, ip: actor.ip }) };
      },
    }),
    defineRoute({
      method: 'PATCH', path: '/v1/reservations/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar reserva',
      bodySchema: reservationPatchSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const current = await reservationsService.findRow({ tenantId: actor.tenantId, reservationId: reservationId(context.params) });
        const input = {
          kind: current.kind as 'lodging' | 'event', packageId: current.packageId, guestName: current.guestName, guestPhone: current.guestPhone,
          guestEmail: current.guestEmail, checkIn: current.checkIn, checkOut: current.checkOut, guests: current.guests, notes: current.notes,
          ...stripUndefined(context.body),
        };
        return { data: await reservationsService.update({ ...actor, reservationId: current.id, input }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/status', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Confirmar, recusar ou cancelar',
      bodySchema: z.object({ status: z.enum(RESERVATION_STATUSES), note: z.string().trim().max(500).default('') }),
      handler: async (context) => ({ data: await reservationsService.setStatus({ ...actorOf(context), reservationId: reservationId(context.params), ...context.body }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/reply-suggestion', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Mensagem sugerida para o hóspede',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const reservation = await reservationsService.findById({ tenantId, reservationId: reservationId(context.params) });
        const window = await conversationsService.windowStateForPhone({ tenantId, phone: reservation.guestPhone });
        return { data: { conversationId: window.conversationId, text: suggestReply({ reservation, tenantName: (await tenantsService.findById(tenantId)).name }), isWindowOpen: window.isWindowOpen } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/reply', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Responder o hóspede pelo WhatsApp',
      bodySchema: z.object({ text: z.string().trim().min(1, 'Escreva a mensagem').max(1000) }),
      handler: async (context) => {
        const actor = actorOf(context);
        const reservation = await reservationsService.findRow({ tenantId: actor.tenantId, reservationId: reservationId(context.params) });
        const { message } = await conversationsService.replyToContact({ ...actor, phone: reservation.guestPhone, text: context.body.text });
        return { data: message };
      },
    }),
  ];
}

type Defined<TValue> = { [TKey in keyof TValue]?: Exclude<TValue[TKey], undefined> };

function stripUndefined<TValue extends Record<string, unknown>>(value: TValue): Defined<TValue> {
  return Object.fromEntries(Object.entries(value).filter(([, inner]) => inner !== undefined)) as Defined<TValue>;
}
