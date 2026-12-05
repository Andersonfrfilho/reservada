// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { contacts, reservations } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { ValidationError } from '@/shared/errors/AppError';
import { canonicalPhone, canonicalPhoneSql } from '@/shared/text/formatters';

import type { ConversationsService } from '../conversations.service';
import type { ApprovedTemplatesSource } from './approvedTemplates';
import {
  CONVERSATION_TEMPLATES, conversationTemplateOptions, fillTemplate, RESERVATION_TEMPLATES, templateOptionsFor, type ReservationTemplateSubject,
} from './reservationTemplates';

const TAG = 'Conversas';

type ConversationReservation = ReservationTemplateSubject & { readonly id: string };

// The reservation the templates talk about: the latest one of the conversation's phone.
async function contactNameOf(params: { readonly database: Database; readonly tenantId: string; readonly phone: string }): Promise<string | null> {
  const [row] = await params.database.select({ name: contacts.name }).from(contacts)
    .where(and(eq(contacts.tenantId, params.tenantId), eq(contacts.phone, params.phone))).limit(1);
  return row?.name ?? null;
}

async function latestReservationOf(params: { readonly database: Database; readonly tenantId: string; readonly phone: string }): Promise<ConversationReservation | undefined> {
  const [row] = await params.database.select({
    id: reservations.id, guestName: reservations.guestName, code: reservations.code, status: reservations.status, checkIn: reservations.checkIn, checkOut: reservations.checkOut, requestType: reservations.requestType,
  }).from(reservations)
    .where(and(eq(reservations.tenantId, params.tenantId), sql`${canonicalPhoneSql(reservations.guestPhone)} = ${canonicalPhone(params.phone)}`))
    .orderBy(desc(reservations.createdAt)).limit(1);
  return row;
}

export function buildConversationTemplatesRoutes(params: {
  readonly database: Database; readonly conversationsService: ConversationsService; readonly approvedTemplates: ApprovedTemplatesSource;
}): RouteDefinition[] {
  const { database, conversationsService, approvedTemplates } = params;
  const permission = PERMISSION.CONVERSATIONS_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: '/v1/conversations/:id/templates', auth: ROUTE_AUTH.STAFF, permission, tag: TAG,
      summary: 'Modelos aprovados que servem à conversa (os da última reserva do telefone e os de retomar a conversa), com o texto preenchido',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const session = await conversationsService.findSession({ tenantId, conversationId: context.params['id'] ?? '' });
        const reservation = await latestReservationOf({ database, tenantId, phone: session.whatsappNumber });
        const [approved, categories] = await Promise.all([approvedTemplates.approvedNames(), approvedTemplates.categories()]);
        // The reservation's own templates first; the ones without a reservation always come after, so no closed window is a dead end.
        const reservationOptions = reservation ? templateOptionsFor(reservation) : [];
        const contactName = await contactNameOf({ database, tenantId, phone: session.whatsappNumber });
        const taken = new Set(reservationOptions.map((option) => option.name));
        const data = [...reservationOptions, ...conversationTemplateOptions({ contactName }, taken)]
          .filter((option) => approved === undefined || approved.has(option.name))
          .map((option) => ({ name: option.name, language: 'pt_BR', status: 'APPROVED', category: categories.get(option.name) ?? '', bodyText: option.preview }));
        return { data };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/conversations/:id/template', auth: ROUTE_AUTH.STAFF, permission, tag: TAG,
      summary: 'Enviar um modelo aprovado ao cliente da conversa (cobrado pela Meta)',
      bodySchema: z.object({ templateName: z.string().trim().min(1).max(100) }),
      handler: async (context) => {
        const actor = actorOf(context);
        const session = await conversationsService.findSession({ tenantId: actor.tenantId, conversationId: context.params['id'] ?? '' });
        const reservation = await latestReservationOf({ database, tenantId: actor.tenantId, phone: session.whatsappNumber });
        // The reservation's version of a template wins (same name, its own data); otherwise the one filled from the contact.
        const reservationTemplate = RESERVATION_TEMPLATES.find((candidate) => candidate.name === context.body.templateName);
        const reservationParameters = reservation ? reservationTemplate?.parametersOf(reservation) : undefined;
        const conversationTemplate = reservationParameters ? undefined : CONVERSATION_TEMPLATES.find((candidate) => candidate.name === context.body.templateName);
        const template = reservationParameters ? reservationTemplate : conversationTemplate;
        const bodyParameters = reservationParameters
          ?? (conversationTemplate ? conversationTemplate.parametersOf({ contactName: await contactNameOf({ database, tenantId: actor.tenantId, phone: session.whatsappNumber }) }) : undefined);
        if (!template || !bodyParameters) throw new ValidationError('Modelo indisponível para esta conversa', { field: 'templateName' });
        const audit = reservationParameters && reservation
          ? { targetKind: 'reservation', targetId: reservation.id } : { targetKind: 'conversation', targetId: session.id };
        const sent = await conversationsService.sendTemplateToContact({
          ...actor, phone: session.whatsappNumber, templateName: template.name, languageCode: template.languageCode, bodyParameters,
          renderedBody: fillTemplate({ body: template.body, parameters: bodyParameters }), audit,
        });
        return { data: sent };
      },
    }),
  ];
}
