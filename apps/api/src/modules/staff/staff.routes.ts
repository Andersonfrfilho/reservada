// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, count, desc, eq, ilike, or } from 'drizzle-orm';
import { z } from 'zod';

import { environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { InvalidCredentialsError as ModuleInvalidCredentialsError, NotAuthenticatedError, type UserSession } from '@adatechnology/user-contracts';
import { parseRefreshCookieValue, type UserModule } from '@adatechnology/user-module';
import { users } from '@adatechnology/user-module/schema';

import { auditEvents } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition, type StaffPrincipal } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { LOCKOUT_SCOPE, LoginLockoutService, type LockoutSubject } from '@/modules/security/loginLockout.service';
import { SECURITY_AUDIT_ACTION, maskEmail, recordSecurityEvent } from '@/modules/security/securityAudit';
import { RateLimitedError, UnauthenticatedError } from '@/shared/errors/AppError';
import { buildOrderBy, sortFields } from '@/shared/http/listQuery';
import { escapeLike } from '@/shared/text/searchFilter';
import { timestampColumnInRange, withDateRange } from '@/shared/time/dateRangeQuery';

import { PERMISSION, ROLE_PERMISSIONS, STAFF_ROLES, STAFF_STATUS } from './shared/permissions.constant';
import { InvalidCredentialsError } from './shared/staff.errors';
import { STAFF_REFRESH_COOKIE, STAFF_REFRESH_COOKIE_PATH } from './staffUserModule';
import { toStaffRole, type StaffUsersService } from './staffUsers.service';

const TAG = 'Equipe';
// Per IP is only a flood guard (staff may share one proxy IP); the tight limit is per IP + e-mail, on top of the per-account lock.
const loginFloodLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
const loginLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
const passwordSchema = z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres').max(200);
const roleSchema = z.enum(STAFF_ROLES as [string, ...string[]]).transform((value) => value as (typeof STAFF_ROLES)[number]);

export type StaffRoutesDependencies = {
  readonly database: Database;
  readonly userModule: UserModule;
  readonly staffUsersService: StaffUsersService;
  readonly tenantsService: TenantsService;
  // The panel shows the test simulator only when the API mounts its routes.
  readonly isSimulatorEnabled: boolean;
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
  const { userModule, staffUsersService, tenantsService, database, isSimulatorEnabled } = dependencies;
  const { useCases } = userModule;
  const lockout = new LoginLockoutService(database, environment.JWT_SECRET);

  // The module locks a real account for a fixed 15 min; this adds the escalation (30 min, 1 h ... 24 h) and also covers e-mails that do not exist.
  async function authenticate(params: { readonly subject: LockoutSubject; readonly email: string; readonly password: string; readonly rememberMe: boolean | undefined; readonly ip: string }) {
    const { subject } = params;
    await lockout.assertNotLocked(subject);
    const session = await useCases.authenticateLocal.execute({
      email: params.email, password: params.password, companyId: subject.tenantId, ipAddress: params.ip,
      ...(params.rememberMe === undefined ? {} : { rememberMe: params.rememberMe }),
    }).catch(async (error: unknown) => {
      if (!(error instanceof ModuleInvalidCredentialsError)) return toAppError(error);
      const outcome = await lockout.registerFailure(subject);
      if (!outcome.hasJustLocked || !outcome.lockedUntil) return toAppError(error);
      await recordSecurityEvent({
        executor: database, tenantId: subject.tenantId, actorKind: 'staff', action: SECURITY_AUDIT_ACTION.STAFF_LOCKOUT, ip: params.ip,
        targetKind: 'staff_email', targetId: maskEmail(params.email), metadata: { lockLevel: outcome.lockLevel, lockedUntil: outcome.lockedUntil.toISOString() },
      });
      throw new RateLimitedError(Math.ceil((outcome.lockedUntil.getTime() - Date.now()) / 1000));
    });
    await lockout.clear(subject);
    return session;
  }

  // The remember-me choice lives on the refresh token (`session.rememberMe`); the cookie value is only the token, and `false` is a session cookie.
  async function sessionResult(session: UserSession) {
    const tenant = await tenantsService.findById(session.user.companyId ?? '');
    const role = toStaffRole(session.user.role);
    return {
      data: {
        accessToken: session.accessToken,
        expiresInSeconds: session.expiresInSeconds,
        staff: {
          id: session.user.id, tenantId: tenant.id, name: session.user.name, email: session.user.email, role,
          permissions: [...ROLE_PERMISSIONS[role]],
          tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, timezone: tenant.timezone },
          isSimulatorEnabled,
        },
      },
      cookies: [{
        name: STAFF_REFRESH_COOKIE, path: STAFF_REFRESH_COOKIE_PATH, sameSite: 'Strict' as const,
        value: session.refreshToken,
        ...(session.rememberMe === false ? {} : { maxAgeSeconds: session.refreshExpiresInSeconds }),
      }],
    };
  }
  // Wrong password, unknown, inactive and locked accounts all answer the same (no account oracle).
  const toAppError = (error: unknown): never => {
    if (error instanceof ModuleInvalidCredentialsError) throw new InvalidCredentialsError();
    if (error instanceof NotAuthenticatedError) throw new UnauthenticatedError();
    throw error;
  };

  return [
    defineRoute({
      method: 'POST', path: '/v1/auth/login', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Entrar no painel',
      bodySchema: z.object({ email: z.string().trim().email('E-mail inválido'), password: z.string().min(1).max(200), rememberMe: z.boolean().optional() }),
      handler: async (context) => {
        loginFloodLimiter.consume(context.ip);
        loginLimiter.consume(`${context.ip}:${context.body.email.toLowerCase()}`);
        const tenant = await tenantsService.findBySlug(environment.DEFAULT_TENANT_SLUG);
        const email = context.body.email.toLowerCase();
        const session = await authenticate({
          subject: { tenantId: tenant.id, scope: LOCKOUT_SCOPE.STAFF, identifier: email }, email, password: context.body.password, rememberMe: context.body.rememberMe, ip: context.ip,
        });
        return sessionResult(session);
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/auth/refresh', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Renovar a sessão do painel',
      handler: async (context) => {
        const rawCookie = context.cookies[STAFF_REFRESH_COOKIE];
        if (!rawCookie) throw new UnauthenticatedError();
        // A cookie issued before the choice was stored carries an `m~`/`s~` prefix: read as a hint for its first rotation only.
        const { token: refreshToken, rememberMe } = parseRefreshCookieValue(rawCookie);
        const session = await useCases.refreshSession.execute({ refreshToken, ...(rememberMe === undefined ? {} : { rememberMe }) }).catch(toAppError);
        return sessionResult(session);
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/auth/logout', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Sair do painel',
      handler: async (context) => {
        const rawCookie = context.cookies[STAFF_REFRESH_COOKIE];
        if (rawCookie) await useCases.signOut.execute({ refreshToken: parseRefreshCookieValue(rawCookie).token }).catch(() => undefined);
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
        status: z.enum([STAFF_STATUS.ACTIVE, STAFF_STATUS.INACTIVE]).optional(), unlock: z.literal(true).optional(),
      }),
      handler: async (context) => ({ data: await staffUsersService.update({ ...actorOf(context), staffId: context.params['id'] ?? '', ...context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/staff/:id/password', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.STAFF_MANAGE, tag: TAG, summary: 'Definir a senha de outro usuário',
      bodySchema: z.object({ password: passwordSchema }),
      handler: async (context) => {
        await staffUsersService.resetPassword({ ...actorOf(context), staffId: context.params['id'] ?? '', password: context.body.password });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/audit', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.AUDIT_READ, tag: TAG, summary: 'Atividade (trilha de auditoria)',
      querySchema: withDateRange({ search: z.string().max(100).optional(), ...sortFields(['createdAt', 'actorName', 'action']), page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(30) }),
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const searchCondition = context.query.search?.trim() ? or(ilike(users.name, `%${escapeLike(context.query.search.trim())}%`), ilike(auditEvents.action, `%${escapeLike(context.query.search.trim())}%`)) : undefined;
        const where = and(eq(auditEvents.tenantId, tenantId), ...timestampColumnInRange(auditEvents.createdAt, context.query), searchCondition);
        const [total] = await database.select({ total: count() }).from(auditEvents).leftJoin(users, eq(users.id, auditEvents.actorId)).where(where);
        const rows = await database.select({ event: auditEvents, actorName: users.name }).from(auditEvents)
          .leftJoin(users, eq(users.id, auditEvents.actorId)).where(where)
          .orderBy(...buildOrderBy({ ...context.query, columns: { createdAt: auditEvents.createdAt, actorName: users.name, action: auditEvents.action }, fallback: [desc(auditEvents.createdAt)] })).limit(context.query.perPage).offset((context.query.page - 1) * context.query.perPage);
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
