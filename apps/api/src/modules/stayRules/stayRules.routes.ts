// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import type { StayCalendar } from '@/shared/booking/stayRules.types';
import { addDaysToIso, isValidIsoDate } from '@/shared/time/dates';
import { occasionOf } from '@/shared/time/holidays';
import { lookupForRequest, translateList, type TranslationSource } from '@/modules/translations/publicTranslations';

import { parseStayRuleBody, STAY_RULE_KINDS, type StayRuleKind } from './stayRule.schema';
import type { StayRulesService } from './stayRules.service';
import { describeBotAnswer, testStayDate } from './stayTest';

const TAG = 'Calendário e temporadas';
const BASE_PATH = '/v1/stay-rules';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_CACHE_SECONDS = 60;
// What the site needs: rules still running or ahead (a past season changes nothing on the calendar).
const PUBLIC_PAST_DAYS = 31;
const publicLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');

function kindOf(value: string | undefined): StayRuleKind {
  const kind = STAY_RULE_KINDS.find((candidate) => candidate === value);
  if (!kind) throw new NotFoundError('Tipo de regra');
  return kind;
}

function idOf(value: string | undefined): string {
  if (value === undefined || !UUID_PATTERN.test(value)) throw new NotFoundError('Regra');
  return value;
}

function parseBody(params: { readonly kind: StayRuleKind; readonly value: unknown }): ReturnType<typeof parseStayRuleBody> {
  try {
    return parseStayRuleBody(params);
  } catch (error) {
    if (error instanceof z.ZodError) throw new ValidationError(error.issues[0]?.message ?? 'Dados inválidos', { field: String(error.issues[0]?.path[0] ?? '') });
    throw error;
  }
}

// Public view: no internal ids beyond the rows' own, only rules that still matter, active seasons only.
export function toPublicCalendar(params: { readonly calendar: StayCalendar; readonly today: string }): StayCalendar {
  const since = addDaysToIso({ isoDate: params.today, days: -PUBLIC_PAST_DAYS });
  return {
    seasons: params.calendar.seasons.filter((season) => season.isActive && season.endsOn >= since),
    daysOff: params.calendar.daysOff,
    blockedDates: params.calendar.blockedDates.filter((blocked) => blocked.endsOn >= since),
  };
}

export type StayRulesRoutesDependencies = {
  readonly stayRules: StayRulesService;
  readonly packagesService: Pick<PackagesService, 'findById'>;
  readonly tenantsService: Pick<TenantsService, 'findBySlug'>;
  readonly holidayCalendars: Pick<HolidayCalendarProvider, 'calendarFor'>;
  readonly now?: () => Date;
  readonly translations?: TranslationSource | undefined;
};

// Staff (catalog:manage, like the package rules they sit over) and the public calendar the site draws.
export function buildStayRulesRoutes(dependencies: StayRulesRoutesDependencies): RouteDefinition[] {
  const { stayRules, packagesService, tenantsService, holidayCalendars } = dependencies;
  const now = dependencies.now ?? (() => new Date());
  const staff = { auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: TAG } as const;
  return [
    defineRoute({
      ...staff, method: 'GET', path: BASE_PATH, summary: 'Temporadas, folgas da equipe e datas bloqueadas',
      handler: async (context) => ({ data: await stayRules.calendar(actorOf(context).tenantId) }),
    }),
    defineRoute({
      ...staff, method: 'GET', path: `${BASE_PATH}/history`, summary: 'Histórico de alterações (antes e depois)',
      handler: async (context) => ({ data: await stayRules.history(actorOf(context).tenantId) }),
    }),
    defineRoute({
      ...staff, method: 'GET', path: `${BASE_PATH}/reservations`, summary: 'Reservas confirmadas do ano (para o calendário)',
      querySchema: z.object({ year: z.coerce.number().int().min(2000).max(2100) }),
      handler: async (context) => ({ data: await stayRules.reservationsOfYear({ tenantId: actorOf(context).tenantId, year: context.query.year }) }),
    }),
    defineRoute({
      ...staff, method: 'GET', path: `${BASE_PATH}/holidays`, summary: 'Feriados do ano da empresa (nacionais, facultativos ligados e municipais)',
      querySchema: z.object({ year: z.coerce.number().int().min(2000).max(2100) }),
      handler: async (context) => {
        const { year } = context.query;
        const calendar = await holidayCalendars.calendarFor({ tenantId: actorOf(context).tenantId, year });
        const holidays = calendar.holidaysBetween({ from: `${year}-01-01`, to: `${year}-12-31` }).flatMap((holiday) => {
          const name = occasionOf({ isoDate: holiday.date, calendar }).holiday;
          return name ? [{ date: holiday.date, name }] : [];
        });
        return { data: holidays };
      },
    }),
    defineRoute({
      ...staff, method: 'GET', path: `${BASE_PATH}/test`, summary: 'Testar uma data: o que o site e o robô oferecem',
      querySchema: z.object({ packageId: z.string().uuid(), date: isoDate, checkOut: isoDate.optional() }),
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const [item, calendar, holidays] = await Promise.all([
          packagesService.findById({ tenantId, packageId: context.query.packageId }), stayRules.calendar(tenantId),
          holidayCalendars.calendarFor({ tenantId, year: Number(context.query.date.slice(0, 4)) }),
        ]);
        const result = testStayDate({ item, calendar, holidays, date: context.query.date, checkOut: context.query.checkOut ?? null });
        return { data: { ...result, botAnswer: describeBotAnswer(result) } };
      },
    }),
    defineRoute({
      ...staff, method: 'POST', path: `${BASE_PATH}/:kind/conflicts`, summary: 'Reservas confirmadas que a regra contradiz (antes de salvar)',
      bodySchema: z.object({ ruleId: z.string().uuid().optional(), rule: z.unknown().optional(), isRemoval: z.boolean().default(false) }),
      handler: async (context) => {
        const kind = kindOf(context.params['kind']);
        const { tenantId } = actorOf(context);
        const rule = context.body.isRemoval ? undefined : parseBody({ kind, value: context.body.rule });
        return { data: await stayRules.conflicts({ tenantId, ruleId: context.body.ruleId, rule, removedKind: kind }) };
      },
    }),
    defineRoute({
      ...staff, method: 'POST', path: `${BASE_PATH}/:kind`, summary: 'Criar temporada, folga ou data bloqueada', bodySchema: z.unknown(),
      handler: async (context) => {
        const actor = actorOf(context);
        const rule = parseBody({ kind: kindOf(context.params['kind']), value: context.body });
        return { status: 201, data: await stayRules.save({ ...actor, rule }) };
      },
    }),
    defineRoute({
      ...staff, method: 'PUT', path: `${BASE_PATH}/:kind/:ruleId`, summary: 'Alterar temporada, folga ou data bloqueada', bodySchema: z.unknown(),
      handler: async (context) => {
        const actor = actorOf(context);
        const rule = parseBody({ kind: kindOf(context.params['kind']), value: context.body });
        return { data: await stayRules.save({ ...actor, ruleId: idOf(context.params['ruleId']), rule }) };
      },
    }),
    defineRoute({
      ...staff, method: 'DELETE', path: `${BASE_PATH}/:kind/:ruleId`, summary: 'Apagar temporada, folga ou data bloqueada',
      handler: async (context) => {
        const actor = actorOf(context);
        return { data: await stayRules.remove({ ...actor, kind: kindOf(context.params['kind']), ruleId: idOf(context.params['ruleId']) }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/stay-calendar', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Temporadas, folgas e datas bloqueadas (calendário do site)',
      handler: async (context) => {
        publicLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const calendar = toPublicCalendar({ calendar: await stayRules.calendar(tenant.id), today: now().toISOString().slice(0, 10) });
        const lookup = await lookupForRequest({ translations: dependencies.translations, tenantId: tenant.id, url: context.url });
        const data = { ...calendar, seasons: translateList({ lookup, entityType: 'season', items: calendar.seasons }) };
        return { response: new Response(JSON.stringify({ data }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${PUBLIC_CACHE_SECONDS}` } }) };
      },
    }),
  ];
}
