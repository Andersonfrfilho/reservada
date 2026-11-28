// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { SUGGESTION_KINDS, type SuggestionProfile } from '@/shared/booking/profileSuggestions';
import { GENDERS, OCCASION_KINDS } from '@/shared/booking/welcome';
import { isValidIsoDate } from '@/shared/time/dates';

import { suggestionOrderSchema, suggestionRuleBodySchema } from './suggestionRule.schema';
import type { SuggestionRulesService } from './suggestionRules.service';

const TAG = 'Sugestões por perfil';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RULES_PATH = '/v1/suggestion-rules';
const previewLimiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });

function idOf(value: string | undefined): string {
  if (value === undefined || !UUID_PATTERN.test(value)) throw new NotFoundError('Regra');
  return value;
}

export type SuggestionsRoutesDependencies = { readonly suggestions: SuggestionRulesService };

// Staff: the rules (settings:manage) and the block of one reservation (reservations:manage).
export function buildSuggestionsRoutes(dependencies: SuggestionsRoutesDependencies): RouteDefinition[] {
  const { suggestions } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: RULES_PATH, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SETTINGS_MANAGE, tag: TAG, summary: 'Regras "se o perfil for X, sugerir Y"',
      handler: async (context) => ({ data: await suggestions.list(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'POST', path: RULES_PATH, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SETTINGS_MANAGE, tag: TAG, summary: 'Criar regra de sugestão', bodySchema: suggestionRuleBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        return { status: 201, data: await suggestions.create({ tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, input: context.body }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: `${RULES_PATH}/order`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SETTINGS_MANAGE, tag: TAG, summary: 'Ordem de prioridade das regras', bodySchema: suggestionOrderSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        return { data: await suggestions.reorder({ tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, ids: context.body.ids }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: `${RULES_PATH}/:ruleId`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SETTINGS_MANAGE, tag: TAG, summary: 'Alterar regra de sugestão', bodySchema: suggestionRuleBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        return { data: await suggestions.update({ tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, ruleId: idOf(context.params['ruleId']), input: context.body }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: `${RULES_PATH}/:ruleId`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.SETTINGS_MANAGE, tag: TAG, summary: 'Apagar regra de sugestão',
      handler: async (context) => {
        const actor = actorOf(context);
        return { data: await suggestions.remove({ tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, ruleId: idOf(context.params['ruleId']) }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/suggestions', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Sugestões para este hóspede (com o motivo de cada uma)',
      handler: async (context) => ({ data: await suggestions.forReservation({ tenantId: actorOf(context).tenantId, reservationId: context.params['id'] ?? '', audience: 'staff' }) }),
    }),
  ];
}

const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');
const personSchema = z.object({ birthDate: isoDate.nullable().default(null), gender: z.enum(GENDERS).nullable().default(null) });
const MAXIMUM_PEOPLE = 60;

// What a booking form knows before it is sent. Used only to match rules: nothing is stored or logged.
const previewSchema = z.object({
  acceptsOffers: z.literal(true),
  kind: z.enum(SUGGESTION_KINDS),
  packageId: z.string().uuid().nullable().default(null),
  checkIn: isoDate,
  checkOut: isoDate.nullable().default(null),
  adults: z.number().int().min(1).max(MAXIMUM_PEOPLE),
  children: z.number().int().min(0).max(MAXIMUM_PEOPLE).default(0),
  childrenAges: z.array(z.number().int().min(0).max(17)).max(MAXIMUM_PEOPLE).default([]),
  occasionKind: z.enum(OCCASION_KINDS).nullable().default(null),
  booker: personSchema.default({ birthDate: null, gender: null }),
  companions: z.array(personSchema).max(MAXIMUM_PEOPLE).default([]),
});

export type GuestSuggestionsRoutesDependencies = {
  readonly suggestions: SuggestionRulesService;
  readonly tenantsService: TenantsService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
};

// Guest side: only what the owner allowed AND the guest opted into; no rule name, no reason, no sign or age.
export function buildGuestSuggestionsRoutes(dependencies: GuestSuggestionsRoutesDependencies): RouteDefinition[] {
  const { suggestions, tenantsService, guestOf } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/suggestions', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Sugestões para a minha reserva (só com o aceite de ofertas)',
      handler: async (context) => {
        const principal = await guestOf(context);
        return { data: await suggestions.forGuestReservation({ tenantId: principal.tenantId, guestAccountId: principal.guestId, reservationCode: context.params['code'] ?? '' }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/suggestions/preview', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Sugestões para o pedido que está sendo preenchido (só com o aceite de ofertas)',
      bodySchema: previewSchema,
      handler: async (context) => {
        previewLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const { acceptsOffers: _acceptsOffers, ...draft } = context.body;
        const profile: SuggestionProfile = { ...draft };
        return { data: await suggestions.forDraft({ tenantId: tenant.id, profile }) };
      },
    }),
  ];
}
