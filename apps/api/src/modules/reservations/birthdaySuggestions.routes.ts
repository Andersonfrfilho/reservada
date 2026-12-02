// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { DEFAULT_ZODIAC_SUGGESTIONS, MAXIMUM_SUGGESTION_LENGTH, ZODIAC_SIGNS, type ZodiacSign, type ZodiacSuggestions } from '@/shared/booking/zodiac';

const TAG = 'Reservas';
const PATH = '/v1/birthday-suggestions';

const suggestionsSchema = z.object({
  suggestions: z.object(Object.fromEntries(ZODIAC_SIGNS.map((sign) => [sign, z.string().trim().max(MAXIMUM_SUGGESTION_LENGTH, `Até ${MAXIMUM_SUGGESTION_LENGTH} caracteres`)])) as Record<ZodiacSign, z.ZodString>).partial(),
});

// The company's own text wins; an empty or missing one falls back to the default.
export function resolveSuggestions(stored: Readonly<Partial<Record<ZodiacSign, string>>> | undefined): ZodiacSuggestions {
  return Object.fromEntries(ZODIAC_SIGNS.map((sign) => [sign, stored?.[sign]?.trim() || DEFAULT_ZODIAC_SUGGESTIONS[sign]])) as ZodiacSuggestions;
}

export type BirthdaySuggestionsRoutesDependencies = { readonly tenantsService: TenantsService };

// Staff only: the per-sign suggestion shown in the reservation detail (the guest never sees it).
export function buildBirthdaySuggestionsRoutes(dependencies: BirthdaySuggestionsRoutesDependencies): RouteDefinition[] {
  const { tenantsService } = dependencies;
  const viewOf = async (tenantId: string) => ({ suggestions: resolveSuggestions((await tenantsService.getSiteSettings(tenantId)).birthdaySuggestions), defaults: DEFAULT_ZODIAC_SUGGESTIONS });
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Sugestões da equipe por signo (aniversário do hóspede)',
      handler: async (context) => ({ data: await viewOf(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Empresa', summary: 'Editar as sugestões por signo (vazio volta ao texto padrão)',
      bodySchema: suggestionsSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const stored: Record<string, string> = {};
        for (const sign of ZODIAC_SIGNS) {
          const text = context.body.suggestions[sign];
          if (text && text !== DEFAULT_ZODIAC_SUGGESTIONS[sign]) stored[sign] = text;
        }
        await tenantsService.mutateSiteSettings({ ...actor, auditAction: AUDIT_ACTION.COMPANY_BIRTHDAY_SUGGESTIONS_CHANGED, mutate: async (current) => ({ ...current, birthdaySuggestions: stored }) });
        return { data: await viewOf(actor.tenantId) };
      },
    }),
  ];
}
