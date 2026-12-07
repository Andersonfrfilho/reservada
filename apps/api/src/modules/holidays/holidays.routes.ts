// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { holidaySettingsSchema, resolveHolidaySettings } from '@/shared/holidays/holidaySettings.schema';
import { isValidIsoDate } from '@/shared/time/dates';

import type { HolidayCalendarProvider } from './holidayCalendar.provider';
import type { TenantHolidaysService } from './tenantHolidays.service';

const PATH = '/v1/company/holidays';
const TAG = 'Empresa';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const createHolidayBodySchema = z.object({
  date: z.string().refine(isValidIsoDate, 'Data inválida'),
  name: z.string().trim().min(1, 'Informe o nome do feriado').max(80, 'O nome passa de 80 letras'),
  isRecurring: z.boolean().default(false),
});

export type HolidaysRoutesDependencies = {
  readonly tenantHolidays: TenantHolidaysService;
  readonly calendars: Pick<HolidayCalendarProvider, 'invalidate'>;
  readonly tenantsService: TenantsService;
};

// Municipal/company holidays and the optional-national setting: owner only (`company:manage`), always for the tenant of the token.
export function buildHolidaysRoutes(dependencies: HolidaysRoutesDependencies): RouteDefinition[] {
  const { tenantHolidays, calendars, tenantsService } = dependencies;
  const staff = { auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG } as const;
  return [
    defineRoute({
      ...staff, method: 'GET', path: PATH, summary: 'Feriados municipais da empresa e a opção dos facultativos nacionais',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const settings = resolveHolidaySettings((await tenantsService.getSiteSettings(tenantId)).holidaySettings);
        return { data: { holidays: await tenantHolidays.list(tenantId), settings } };
      },
    }),
    defineRoute({
      ...staff, method: 'POST', path: PATH, summary: 'Cadastrar feriado municipal ou da empresa', bodySchema: createHolidayBodySchema,
      handler: async (context) => ({ status: 201, data: await tenantHolidays.create({ ...actorOf(context), ...context.body }) }),
    }),
    defineRoute({
      ...staff, method: 'DELETE', path: `${PATH}/:holidayId`, summary: 'Remover feriado da empresa',
      handler: async (context) => {
        const holidayId = context.params['holidayId'];
        if (holidayId === undefined || !UUID_PATTERN.test(holidayId)) throw new NotFoundError('Feriado');
        await tenantHolidays.remove({ ...actorOf(context), holidayId });
        return { status: 204 };
      },
    }),
    defineRoute({
      ...staff, method: 'PUT', path: `${PATH}/settings`, summary: 'Contar Carnaval e Corpus Christi como feriado', bodySchema: holidaySettingsSchema,
      handler: async (context) => {
        const settings = await tenantsService.mutateSiteSettings({
          ...actorOf(context), auditAction: AUDIT_ACTION.COMPANY_HOLIDAY_SETTINGS_CHANGED,
          mutate: async (current) => ({ ...current, holidaySettings: context.body }),
          describeChange: ({ before, after }) => ({ before: resolveHolidaySettings(before.holidaySettings), after: resolveHolidaySettings(after.holidaySettings) }),
        });
        calendars.invalidate(actorOf(context).tenantId);
        return { data: resolveHolidaySettings(settings.holidaySettings) };
      },
    }),
  ];
}
