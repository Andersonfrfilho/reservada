// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { readRequestLocale } from '@/shared/i18n/requestLocale';
import { isValidCpf } from '@/shared/text/cpf';

import { normalizePersonName } from '@adatechnology/document-intake';

import { PASSWORD_MAX_LENGTH } from './guestPassword';
import type { GuestPasswordAuthService } from './guestPasswordAuth.service';
import { GUEST_SESSION_COOKIE, GUEST_SESSION_COOKIE_PATH, GUEST_SESSION_TTL_SECONDS } from './guests.service';

const TAG = 'Público';
// Per IP only floods; the tight limits are per IP + identifier, on top of the persisted lockout.
const floodLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const identifierLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const mailLimiter = createRateLimiter({ limit: 5, windowMs: 15 * 60_000 });

const emailSchema = z.string().trim().email('E-mail inválido').max(200);
const passwordSchema = z.string().min(1, 'Informe a senha').max(PASSWORD_MAX_LENGTH);
const cpfSchema = z.string().trim().max(20).refine(isValidCpf, 'Informe um CPF válido');
const phoneSchema = z.string().trim().min(8, 'Informe o telefone com DDD').max(30);
const tokenSchema = z.string().trim().min(20).max(200);

function sessionCookie(value: string, maxAgeSeconds: number) {
  return { name: GUEST_SESSION_COOKIE, value, path: GUEST_SESSION_COOKIE_PATH, maxAgeSeconds, sameSite: 'Lax' as const };
}

export type GuestAuthRoutesDependencies = {
  readonly passwordAuth: GuestPasswordAuthService;
  readonly tenantsService: TenantsService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<{ readonly tenantId: string; readonly guestId: string }>;
};

export function buildGuestAuthRoutes(dependencies: GuestAuthRoutesDependencies): RouteDefinition[] {
  const { passwordAuth, tenantsService, guestOf } = dependencies;
  const tenantOf = (context: RequestContext<unknown, unknown>) => tenantsService.findBySlug(context.params['slug'] ?? '');
  const throttle = (context: RequestContext<unknown, unknown>, identifier: string) => {
    floodLimiter.consume(context.ip);
    identifierLimiter.consume(`${context.ip}:${identifier.toLowerCase().replace(/[^a-z0-9@.]/g, '')}`);
  };
  return [
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Criar conta do hóspede (nome, telefone, CPF, e-mail e senha)',
      bodySchema: z.object({ name: z.string().trim().min(2, 'Informe o nome').max(120).transform(normalizePersonName), phone: phoneSchema, cpf: cpfSchema, email: emailSchema, password: passwordSchema }),
      handler: async (context) => {
        throttle(context, context.body.phone);
        const tenant = await tenantOf(context);
        const { guest, sessionToken } = await passwordAuth.register({ tenantId: tenant.id, ...context.body, ip: context.ip, locale: readRequestLocale(context.url) });
        return { status: 201, data: guest, cookies: [sessionCookie(sessionToken, GUEST_SESSION_TTL_SECONDS)] };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/login', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Entrar na área do hóspede (e-mail ou telefone, e senha)',
      bodySchema: z.object({ identifier: z.string().trim().min(3).max(200), password: passwordSchema }),
      handler: async (context) => {
        throttle(context, context.body.identifier);
        const tenant = await tenantOf(context);
        const { guest, sessionToken } = await passwordAuth.login({ tenantId: tenant.id, ...context.body, ip: context.ip, locale: readRequestLocale(context.url) });
        return { data: guest, cookies: [sessionCookie(sessionToken, GUEST_SESSION_TTL_SECONDS)] };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/password-setup', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Criar a senha de uma conta antiga (confirma o CPF uma vez)',
      bodySchema: z.object({ phone: phoneSchema, cpf: cpfSchema, password: passwordSchema, email: emailSchema.optional() }),
      handler: async (context) => {
        throttle(context, context.body.phone);
        const tenant = await tenantOf(context);
        const { guest, sessionToken } = await passwordAuth.setupPassword({ tenantId: tenant.id, ...context.body, ip: context.ip, locale: readRequestLocale(context.url) });
        return { data: guest, cookies: [sessionCookie(sessionToken, GUEST_SESSION_TTL_SECONDS)] };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/email/confirm', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Confirmar o e-mail pelo link recebido',
      bodySchema: z.object({ token: tokenSchema }),
      handler: async (context) => {
        floodLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        await passwordAuth.confirmEmail({ tenantId: tenant.id, token: context.body.token });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/email/resend', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Reenviar o e-mail de confirmação',
      handler: async (context) => {
        const principal = await guestOf(context);
        mailLimiter.consume(`${context.ip}:${principal.guestId}`);
        await passwordAuth.requestEmailConfirmation(principal);
        return { status: 202 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/password-reset/request', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedir o link para redefinir a senha (sempre responde 202)',
      bodySchema: z.object({ email: emailSchema }),
      handler: async (context) => {
        floodLimiter.consume(context.ip);
        mailLimiter.consume(`${context.ip}:${context.body.email.toLowerCase()}`);
        const tenant = await tenantOf(context);
        await passwordAuth.requestPasswordReset({ tenantId: tenant.id, email: context.body.email, locale: readRequestLocale(context.url) });
        return { status: 202 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/password-link/request', auth: ROUTE_AUTH.PUBLIC, tag: TAG,
      summary: 'Pedir um novo link para criar ou redefinir a senha, por e-mail ou telefone (sempre responde 202; o link vai só para o e-mail da conta)',
      bodySchema: z.object({ identifier: z.string().trim().min(3).max(200) }),
      handler: async (context) => {
        floodLimiter.consume(context.ip);
        mailLimiter.consume(`${context.ip}:${context.body.identifier.toLowerCase()}`);
        identifierLimiter.consume(`link:${context.body.identifier.toLowerCase().replace(/[^a-z0-9@.]/g, '')}`);
        const tenant = await tenantOf(context);
        await passwordAuth.requestPasswordLink({ tenantId: tenant.id, identifier: context.body.identifier, locale: readRequestLocale(context.url) });
        return { status: 202 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/password-reset/confirm', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Definir a nova senha com o link recebido',
      bodySchema: z.object({ token: tokenSchema, password: passwordSchema }),
      handler: async (context) => {
        floodLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        await passwordAuth.confirmPasswordReset({ tenantId: tenant.id, ...context.body });
        return { status: 204 };
      },
    }),
  ];
}
