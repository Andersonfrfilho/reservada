// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION, hasPermission, type Permission } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { BUSINESS_TIME_ZONE, addDaysToIso, readLocalClock } from '@/shared/time/dates';
import { withDateRange } from '@/shared/time/dateRangeQuery';

import type { DashboardService } from './dashboard.service';
import type { DashboardView } from './dashboard.types';

export type DashboardRoutesDependencies = {
  readonly dashboardService: DashboardService;
  readonly tenantsService: TenantsService;
  readonly now?: (() => Date) | undefined;
};

type Period = { readonly from: string; readonly to: string };

function monthOf(today: string): Period {
  const from = `${today.slice(0, 7)}-01`;
  const nextMonth = new Date(`${from}T00:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  return { from, to: addDaysToIso({ isoDate: nextMonth.toISOString().slice(0, 10), days: -1 }) };
}

function resolvePeriod(params: { readonly today: string; readonly from?: string | undefined; readonly to?: string | undefined }): Period {
  const month = monthOf(params.today);
  const period = { from: params.from ?? month.from, to: params.to ?? month.to };
  if (period.from > period.to) throw new ValidationError('A data final vem antes da inicial');
  return period;
}

// Each block follows the permission of the screen it summarises, so a role never sees numbers it cannot open.
export function buildDashboardRoutes(dependencies: DashboardRoutesDependencies): RouteDefinition[] {
  const { dashboardService, tenantsService } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/dashboard', auth: ROUTE_AUTH.STAFF, tag: 'Visão geral', summary: 'Resumo do dia, pendências e ocupação',
      querySchema: withDateRange({ unitId: z.string().uuid().optional() }),
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const role = context.staff?.role ?? 'front_desk';
        const can = (permission: Permission): boolean => hasPermission({ role, permission });
        const tenant = await tenantsService.findById(tenantId);
        const units = [{ id: tenant.id, name: tenant.name }];
        if (context.query.unitId !== undefined && !units.some((unit) => unit.id === context.query.unitId)) throw new NotFoundError('Unidade');
        const today = readLocalClock({ now: dependencies.now?.() ?? new Date(), timezone: BUSINESS_TIME_ZONE }).date;
        const period = resolvePeriod({ today, from: context.query.from, to: context.query.to });
        const scope = { tenantId };
        const when = <TValue>(permission: Permission, load: () => Promise<TValue>): Promise<TValue | null> => (can(permission) ? load() : Promise.resolve(null));
        const [agenda, advanceOrders, waiting, handoff, occupancy, estimatedValue, recent] = await Promise.all([
          when(PERMISSION.RESERVATIONS_MANAGE, () => dashboardService.agenda({ ...scope, today })),
          when(PERMISSION.ORDERS_MANAGE, () => dashboardService.advanceOrdersToday({ ...scope, today })),
          when(PERMISSION.RESERVATIONS_MANAGE, () => dashboardService.waiting(scope)),
          when(PERMISSION.CONVERSATIONS_MANAGE, () => dashboardService.handoff(scope)),
          when(PERMISSION.RESERVATIONS_MANAGE, () => dashboardService.occupancy({ ...scope, today })),
          when(PERMISSION.RESERVATIONS_MANAGE, () => dashboardService.estimatedValue({ ...scope, period })),
          when(PERMISSION.AUDIT_READ, () => dashboardService.recent(scope)),
        ]);
        const view: DashboardView = { today, period, units, unitId: context.query.unitId ?? tenant.id, agenda, advanceOrders, waiting, handoff, occupancy, estimatedValue, recent };
        return { data: view };
      },
    }),
  ];
}
