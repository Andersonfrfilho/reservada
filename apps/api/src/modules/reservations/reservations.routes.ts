// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import type { ConversationsService } from '@/modules/whatsapp/conversations.service';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import type { ReservationReplyStatus } from '@/modules/notification/templates.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { csvEnumList, sortFields } from '@/shared/http/listQuery';
import { normalizePersonName } from '@adatechnology/document-intake';
import { withDateRange } from '@/shared/time/dateRangeQuery';
import { describeIsoDate } from '@/shared/time/dates';
import { ValidationError } from '@/shared/errors/AppError';
import type { ApprovedTemplatesSource } from '@/modules/whatsapp/templates/approvedTemplates';
import { fillTemplate, RESERVATION_TEMPLATES, templateOptionsFor } from '@/modules/whatsapp/templates/reservationTemplates';

import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { resolveParty } from '@/shared/booking/party';

import { prepareCompanions } from './reservationCompanion.rules';
import { companionInputSchema, MAXIMUM_COMPANIONS } from './reservationCompanion.types';
import { babyFields, welcomeFields } from './reservationWelcome.schema';
import { BILLING_KINDS } from './reservationBilling.types';
import { RESERVATION_CHANNELS, RESERVATION_KINDS, RESERVATION_STATUSES, STAFF_SETTABLE_STATUSES, type ReservationStatus, type ReservationView } from './reservation.types';
import { PAYMENT_METHODS } from '@/shared/booking/paymentTerms';

import { isConvertibleRequest } from './holdGuards';
import type { PlaceHoldService } from './placeHold.service';
import type { ReservationsService } from './reservations.service';

const TAG = 'Reservas';
const MAXIMUM_TOTAL_CENTS = 100_000_000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const reservationFields = {
  kind: z.enum(['lodging', 'event']),
  packageId: z.string().uuid().nullable(),
  guestName: z.string().trim().min(2, 'Informe o nome').max(120).transform(normalizePersonName),
  guestPhone: z.string().trim().min(8, 'Informe o telefone com DDD').max(30),
  guestEmail: z.string().trim().email('E-mail inválido').max(200).nullable(),
  checkIn: z.string().regex(DATE_PATTERN, 'Data inválida'),
  checkOut: z.string().regex(DATE_PATTERN, 'Data inválida').nullable(),
  // Legacy total; adults + children (+ one age per child) is the way to send the group.
  guests: z.number().int().min(1, 'Informe quantas pessoas').max(1000).optional(),
  adults: z.number().int().min(1, 'Informe ao menos um adulto').max(1000).optional(),
  children: z.number().int().min(0).max(1000).optional(),
  childrenAges: z.array(z.number().int().min(0, 'Idade inválida').max(17, 'Criança tem até 17 anos')).max(1000).optional(),
  ...babyFields,
  ...welcomeFields,
  notes: z.string().trim().max(1000),
  // Occupancy profile of a package priced by profile (spec 006).
  priceOptionKey: z.string().trim().max(40).nullable().optional(),
  hasPet: z.boolean().optional(),
};

export const reservationInputSchema = z.object({
  ...reservationFields,
  packageId: reservationFields.packageId.default(null),
  guestEmail: reservationFields.guestEmail.default(null),
  checkOut: reservationFields.checkOut.default(null),
  notes: reservationFields.notes.default(''),
  companions: z.array(companionInputSchema).max(MAXIMUM_COMPANIONS).optional(),
});

const reservationPatchSchema = z.object(reservationFields).partial();

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function describeDates(reservation: ReservationView): string {
  if (reservation.reservedTime) return `${describeIsoDate(reservation.checkIn)} às ${reservation.reservedTime}`;
  return reservation.checkOut ? `${describeIsoDate(reservation.checkIn)} a ${describeIsoDate(reservation.checkOut)}` : describeIsoDate(reservation.checkIn);
}

// No dedicated reply text for a hold or an expiry yet: they borrow the closest one.
const REPLY_STATUS: Readonly<Record<ReservationStatus, ReservationReplyStatus>> = {
  pending: 'pending', awaiting_payment: 'pending', payment_confirming: 'pending', confirmed: 'confirmed', expired: 'cancelled', refused: 'refused', cancelled: 'cancelled',
};

export function suggestReply(params: { readonly botTexts: BotTextRenderer; readonly tenantId: string; readonly reservation: ReservationView; readonly tenantName: string }): Promise<string> {
  const { reservation } = params;
  return params.botTexts.renderReservationReply({
    tenantId: params.tenantId, status: REPLY_STATUS[reservation.status],
    variables: { guestFirstName: firstName(reservation.guestName), reservationCode: reservation.code, reservationDates: describeDates(reservation), tenantName: params.tenantName },
  });
}

export type ReservationsRoutesDependencies = {
  readonly reservationsService: ReservationsService;
  readonly placeHold: Pick<PlaceHoldService, 'convertToHold'>;
  readonly conversationsService: ConversationsService;
  readonly tenantsService: TenantsService;
  readonly botTexts: BotTextRenderer;
  readonly approvedTemplates?: ApprovedTemplatesSource;
};

export function buildReservationsRoutes(dependencies: ReservationsRoutesDependencies): RouteDefinition[] {
  const { reservationsService, conversationsService, tenantsService, botTexts, placeHold } = dependencies;
  const permission = PERMISSION.RESERVATIONS_MANAGE;
  const reservationId = (params: Readonly<Record<string, string>>): string => params['id'] ?? '';
  return [
    defineRoute({
      method: 'GET', path: '/v1/reservations', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Listar reservas',
      querySchema: withDateRange({
        status: csvEnumList(RESERVATION_STATUSES), channel: csvEnumList(RESERVATION_CHANNELS), kind: csvEnumList(RESERVATION_KINDS), billing: csvEnumList(BILLING_KINDS), search: z.string().max(100).optional(),
        ...sortFields(['code', 'guestName', 'kind', 'checkIn', 'guests', 'channel', 'status', 'createdAt']),
        page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(20),
      }),
      handler: async (context) => {
        const { items, total } = await reservationsService.list({ tenantId: actorOf(context).tenantId, ...context.query });
        return { data: items, pagination: { total, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Detalhe da reserva',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const detail = await reservationsService.findById({ tenantId, reservationId: reservationId(context.params) });
        const rules = resolveBookingRules((await tenantsService.getSiteSettings(tenantId)).bookingRules);
        return { data: { ...detail, canPlaceHold: rules.isPrepaidBookingEnabled && isConvertibleRequest(detail) } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/reservations', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Criar reserva pelo painel',
      bodySchema: reservationInputSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const { companions: companionInputs, ...fields } = context.body;
        const party = resolveParty(fields);
        const companions = prepareCompanions({ companions: companionInputs ?? [], isCompany: false, existing: [], party });
        return { status: 201, data: await reservationsService.create({ tenantId: actor.tenantId, channel: 'panel', input: { ...fields, ...party, companions }, createdByStaffId: actor.actorId, ip: actor.ip }) };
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
          guestEmail: current.guestEmail, checkIn: current.checkIn, checkOut: current.checkOut, notes: current.notes,
          ...stripUndefined(context.body),
          ...resolveParty(hasPartyField(context.body) ? context.body : { adults: current.adults, children: current.children, childrenAges: current.childrenAges, childrenMonths: current.childrenMonths, cribsNeeded: current.cribsNeeded }),
        };
        return { data: await reservationsService.update({ ...actor, reservationId: current.id, input }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/status', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Confirmar, recusar ou cancelar',
      bodySchema: z.object({ status: z.enum(STAFF_SETTABLE_STATUSES), note: z.string().trim().max(500).default('') }),
      handler: async (context) => ({ data: await reservationsService.setStatus({ ...actorOf(context), reservationId: reservationId(context.params), ...context.body }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/hold', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Transformar o pedido em pré-reserva aguardando pagamento',
      bodySchema: z.object({ paymentMethod: z.enum(PAYMENT_METHODS).optional(), totalCents: z.number().int().min(1).max(MAXIMUM_TOTAL_CENTS).optional() }),
      handler: async (context) => ({ data: await placeHold.convertToHold({ ...actorOf(context), reservationId: reservationId(context.params), ...context.body }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/reply-suggestion', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Mensagem sugerida para o hóspede',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const reservation = await reservationsService.findById({ tenantId, reservationId: reservationId(context.params) });
        const window = await conversationsService.windowStateForPhone({ tenantId, phone: reservation.guestPhone });
        return { data: { conversationId: window.conversationId, text: await suggestReply({ botTexts, tenantId, reservation, tenantName: (await tenantsService.findById(tenantId)).name }), isWindowOpen: window.isWindowOpen } };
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
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/reply-templates', auth: ROUTE_AUTH.STAFF, permission, tag: TAG,
      summary: 'Modelos do WhatsApp para falar com o hóspede com a janela de 24 h fechada (prévia com os dados da reserva)',
      handler: async (context) => {
        const reservation = await reservationsService.findById({ tenantId: actorOf(context).tenantId, reservationId: reservationId(context.params) });
        const approved = await dependencies.approvedTemplates?.approvedNames();
        return { data: templateOptionsFor({ guestName: reservation.guestName, code: reservation.code, status: reservation.status, checkIn: reservation.checkIn, checkOut: reservation.checkOut, requestType: reservation.requestType })
          .filter((option) => approved === undefined || approved.has(option.name)) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/reply-template', auth: ROUTE_AUTH.STAFF, permission, tag: TAG,
      summary: 'Enviar um modelo aprovado do WhatsApp ao hóspede (cobrado pela Meta)',
      bodySchema: z.object({ templateName: z.string().trim().min(1).max(100) }),
      handler: async (context) => {
        const actor = actorOf(context);
        const reservation = await reservationsService.findById({ tenantId: actor.tenantId, reservationId: reservationId(context.params) });
        const template = RESERVATION_TEMPLATES.find((candidate) => candidate.name === context.body.templateName);
        const bodyParameters = template?.parametersOf({ guestName: reservation.guestName, code: reservation.code, status: reservation.status, checkIn: reservation.checkIn, checkOut: reservation.checkOut, requestType: reservation.requestType });
        if (!template || !bodyParameters) throw new ValidationError('Modelo indisponível para esta reserva', { field: 'templateName' });
        const sent = await conversationsService.sendTemplateToContact({
          ...actor, phone: reservation.guestPhone, templateName: template.name, languageCode: template.languageCode, bodyParameters,
          renderedBody: fillTemplate({ body: template.body, parameters: bodyParameters }),
          audit: { targetKind: 'reservation', targetId: reservation.id },
        });
        return { data: sent };
      },
    }),
  ];
}

const PARTY_FIELDS = ['guests', 'adults', 'children', 'childrenAges', 'childrenMonths', 'cribsNeeded'] as const;

function hasPartyField(body: Readonly<Record<string, unknown>>): boolean {
  return PARTY_FIELDS.some((field) => body[field] !== undefined);
}

type Defined<TValue> = { [TKey in keyof TValue]?: Exclude<TValue[TKey], undefined> };

function stripUndefined<TValue extends Record<string, unknown>>(value: TValue): Defined<TValue> {
  return Object.fromEntries(Object.entries(value).filter(([, inner]) => inner !== undefined)) as Defined<TValue>;
}
