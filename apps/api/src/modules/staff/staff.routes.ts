// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, count, desc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { environment, isSimulatorEnabled } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { auditEvents, staffUsers } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition, type StaffPrincipal } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { UnauthenticatedError } from '@/shared/errors/AppError';

import { PERMISSION, ROLE_PERMISSIONS, STAFF_ROLES, STAFF_STATUS } from './shared/permissions.constant';
import {
  ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS, STAFF_REFRESH_COOKIE, STAFF_REFRESH_COOKIE_PATH,
} from './shared/tokens';
import type { StaffAuthService, StaffSessionResult } from './staffAuth.service';
import type { StaffUsersService } from './staffUsers.service';

const TAG = 'Equipe';
const loginLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
const passwordSchema = z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres').max(200);
const roleSchema = z.enum(STAFF_ROLES as [string, ...string[]]).transform((value) => value as (typeof STAFF_ROLES)[number]);

export type StaffRoutesDependencies = {
  readonly database: Database;
  readonly staffAuthService: StaffAuthService;
  readonly staffUsersService: StaffUsersService;
  readonly tenantsService: TenantsService;
};

function requireStaff(context: RequestContext<unknown, unknown>): StaffPrincipal {
  if (!context.staff) throw new UnauthenticatedError();
  return context.staff;
}

export function actorOf(context: RequestContext<unknown, unknown>): { tenantId: string; actorId: string; ip: string } {
  const staff = requireStaff(context);
  return { tenantId: staff.tenantId, actorId: staff.staffId, ip: context.ip };
}

export function buildStaffRoutes(dependencies: StaffRoutesDependencies): RouteDefinition[] {
  const { staffAuthService, staffUsersService, tenantsService, database } = dependencies;

  async function sessionResult(session: StaffSessionResult) {
    const tenant = await tenantsService.findById(session.staff.tenantId);
    return {
      data: {
        accessToken: session.accessToken,
        expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
        staff: {
          ...session.staff,
          permissions: [...ROLE_PERMISSIONS[session.staff.role]],
          tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, timezone: tenant.timezone },
          isSimulatorEnabled,
        },
      },
      cookies: [{ name: STAFF_REFRESH_COOKIE, value: session.refreshToken, path: STAFF_REFRESH_COOKIE_PATH, maxAgeSeconds: REFRESH_TOKEN_TTL_SECONDS, sameSite: 'Strict' as const }],
    };
  }

  return [
    defineRoute({
      method: 'POST', path: '/v1/auth/login', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Entrar no painel',
      bodySchema: z.object({ email: z.string().trim().email('E-mail inválido'), password: z.string().min(1).max(200) }),
      handler: async (context) => {
        loginLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(environment.DEFAULT_TENANT_SLUG);
        return sessionResult(await staffAuthService.login({ tenantId: tenant.id, email: context.body.email, password: context.body.password, ip: context.ip }));
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/auth/refresh', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Renovar a sessão do painel',
      handler: async (context) => {
        const refreshToken = context.cookies[STAFF_REFRESH_COOKIE];
        if (!refreshToken) throw new UnauthenticatedError();
        return sessionResult(await staffAuthService.refresh(refreshToken));
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/auth/logout', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Sair do painel',
      handler: async (context) => {
        await staffAuthService.logout(context.cookies[STAFF_REFRESH_COOKIE]);
        return { status: 204, cookies: [{ name: STAFF_REFRESH_COOKIE, value: '', path: STAFF_REFRESH_COOKIE_PATH, maxAgeSeconds: 0, sameSite: 'Strict' }] };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/me', auth: ROUTE_AUTH.STAFF, tag: TAG, summary: 'Usuário logado',
      handler: async (context) => {
        const staff = requireStaff(context);
        const profile = await staffUsersService.findProfile({ tenantId: staff.tenantId, staffId: staff.staffId });
        const tenant = await tenantsService.findById(staff.tenantId);
        return { data: {
          ...profile, permissions: [...ROLE_PERMISSIONS[profile.role]],
          tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, timezone: tenant.timezone }, isSimulatorEnabled,
        } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/staff', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.STAFF_MANAGE, tag: TAG, summary: 'Listar usuários',
      handler: async (context) => ({ data: await staffUsersService.list(requireStaff(context).tenantId) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/staff', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.STAFF_MANAGE, tag: TAG, summary: 'Criar usuário',
      bodySchema: z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email('E-mail inválido'), password: passwordSchema, role: roleSchema }),
      handler: async (context) => ({ status: 201, data: await staffUsersService.create({ ...actorOf(context), ...context.body }) }),
    }),
    defineRoute({
      method: 'PATCH', path: '/v1/staff/:id', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.STAFF_MANAGE, tag: TAG, summary: 'Alterar usuário',
      bodySchema: z.object({
        name: z.string().trim().min(2).max(120).optional(), role: roleSchema.optional(),
        status: z.enum([STAFF_STATUS.ACTIVE, STAFF_STATUS.INACTIVE]).optional(), password: passwordSchema.optional(),
      }),
      handler: async (context) => ({ data: await staffUsersService.update({ ...actorOf(context), staffId: context.params['id'] ?? '', ...context.body }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/audit', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.AUDIT_READ, tag: TAG, summary: 'Atividade (trilha de auditoria)',
      querySchema: z.object({ page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(30) }),
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const where = and(eq(auditEvents.tenantId, tenantId));
        const [total] = await database.select({ total: count() }).from(auditEvents).where(where);
        const rows = await database.select({ event: auditEvents, actorName: staffUsers.name }).from(auditEvents)
          .leftJoin(staffUsers, eq(staffUsers.id, auditEvents.actorId)).where(where)
          .orderBy(desc(auditEvents.createdAt)).limit(context.query.perPage).offset((context.query.page - 1) * context.query.perPage);
        return {
          data: rows.map(({ event, actorName }) => ({
            id: event.id, action: event.action, actorName, targetKind: event.targetKind, targetId: event.targetId,
            metadata: event.metadata, createdAt: event.createdAt.toISOString(),
          })),
          pagination: { total: total?.total ?? 0, page: context.query.page, perPage: context.query.perPage },
        };
      },
    }),
  ];
}
