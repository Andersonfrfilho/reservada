// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import {
  ConfirmationTokenInvalidError, CurrentPasswordInvalidError, EmailAlreadyExistsError, InvalidCredentialsError as ModuleInvalidCredentialsError, NotAuthenticatedError,
  PhoneAlreadyExistsError, PhoneInvalidError, WeakPasswordError,
} from '@adatechnology/user-contracts';
import { parseRefreshCookieValue, type UserModule } from '@adatechnology/user-module';
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { CurrentPasswordInvalidError as StaffCurrentPasswordInvalidError, GuestPhoneAlreadyUsedError, PhoneInvalidError as StaffPhoneInvalidError } from '@/modules/guests/guests.errors';
import { UnauthenticatedError, ValidationError } from '@/shared/errors/AppError';
import { formatPhone } from '@/shared/text/formatters';

import { actorOf } from './staff.routes';
import { EmailAlreadyUsedError } from './shared/staff.errors';
import { PERMISSION } from './shared/permissions.constant';
import { STAFF_REFRESH_COOKIE, STAFF_REFRESH_COOKIE_PATH } from './staffUserModule';
import type { StaffUsersService } from './staffUsers.service';

const TAG = 'Equipe';
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 200;
const INVALID_LINK_MESSAGE = 'Este link não vale mais. Peça um novo.';
const SENSITIVE_LIMIT = 8;
const SENSITIVE_WINDOW_MS = 15 * 60_000;
const sensitiveLimiter = createRateLimiter({ limit: SENSITIVE_LIMIT, windowMs: SENSITIVE_WINDOW_MS });
const recoveryLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const confirmLimiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });
const newPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH, `Use pelo menos ${String(PASSWORD_MIN_LENGTH)} caracteres`).max(PASSWORD_MAX_LENGTH);
const currentPasswordSchema = z.string().min(1, 'Informe a senha atual').max(PASSWORD_MAX_LENGTH);

// The module speaks its own errors; the panel gets the app's (same codes the guest area answers).
function toAppError(error: unknown): never {
  if (error instanceof CurrentPasswordInvalidError || error instanceof ModuleInvalidCredentialsError) throw new StaffCurrentPasswordInvalidError();
  if (error instanceof WeakPasswordError) throw new ValidationError(error.message, { field: 'newPassword' });
  if (error instanceof EmailAlreadyExistsError) throw new EmailAlreadyUsedError();
  if (error instanceof PhoneInvalidError) throw new StaffPhoneInvalidError();
  if (error instanceof PhoneAlreadyExistsError) throw new GuestPhoneAlreadyUsedError();
  if (error instanceof ConfirmationTokenInvalidError) throw new ValidationError(INVALID_LINK_MESSAGE);
  if (error instanceof NotAuthenticatedError) throw new UnauthenticatedError();
  throw error;
}

export type StaffAccountRoutesDependencies = { readonly userModule: UserModule; readonly staffUsersService: StaffUsersService };

// The signed-in person changes their own password, e-mail and phone (each asks the current password); the team manager recovers someone's access.
export function buildStaffAccountRoutes(dependencies: StaffAccountRoutesDependencies): RouteDefinition[] {
  const { userModule, staffUsersService } = dependencies;
  const { useCases } = userModule;
  return [
    defineRoute({
      method: 'GET', path: '/v1/me/account', auth: ROUTE_AUTH.STAFF, tag: TAG, summary: 'Contato e confirmações do próprio acesso',
      handler: async (context) => {
        const { tenantId, actorId } = actorOf(context);
        const profile = await useCases.getProfile.execute({ id: actorId, companyId: tenantId }).catch(toAppError);
        return { data: { email: profile.email, isEmailVerified: profile.emailVerified === true, phone: profile.phone ? formatPhone(profile.phone) : null, isPhoneVerified: profile.phoneVerified === true } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/me/password', auth: ROUTE_AUTH.STAFF, tag: TAG, summary: 'Trocar a própria senha (as outras sessões encerram, esta continua)',
      bodySchema: z.object({ currentPassword: currentPasswordSchema, newPassword: newPasswordSchema }),
      handler: async (context) => {
        const { tenantId, actorId } = actorOf(context);
        sensitiveLimiter.consume(`password:${actorId}`);
        const rawCookie = context.cookies[STAFF_REFRESH_COOKIE];
        const rememberMe = rawCookie ? parseRefreshCookieValue(rawCookie).rememberMe : undefined;
        const kept = await useCases.changePassword.execute({
          id: actorId, companyId: tenantId, currentPassword: context.body.currentPassword, newPassword: context.body.newPassword,
          keepSession: rememberMe === undefined ? {} : { rememberMe },
        }).catch(toAppError);
        if (!kept) return { status: 204 };
        return {
          status: 204,
          cookies: [{
            name: STAFF_REFRESH_COOKIE, path: STAFF_REFRESH_COOKIE_PATH, sameSite: 'Strict' as const, value: kept.refreshToken,
            ...(kept.rememberMe === false ? {} : { maxAgeSeconds: kept.refreshExpiresInSeconds }),
          }],
        };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/me/email/change', auth: ROUTE_AUTH.STAFF, tag: TAG, summary: 'Pedir a troca do próprio e-mail (o link vai ao endereço novo)',
      bodySchema: z.object({ currentPassword: currentPasswordSchema, newEmail: z.string().trim().email('E-mail inválido').max(320) }),
      handler: async (context) => {
        const { tenantId, actorId } = actorOf(context);
        sensitiveLimiter.consume(`email:${actorId}`);
        await useCases.requestEmailChange.execute({ id: actorId, companyId: tenantId, currentPassword: context.body.currentPassword, newEmail: context.body.newEmail.toLowerCase() }).catch(toAppError);
        return { status: 202 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/auth/email/confirm', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Confirmar o novo e-mail com o link recebido',
      bodySchema: z.object({ token: z.string().min(20).max(200) }),
      handler: async (context) => {
        confirmLimiter.consume(context.ip);
        await useCases.confirmEmailChange.execute({ rawToken: context.body.token }).catch(toAppError);
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/me/phone', auth: ROUTE_AUTH.STAFF, tag: TAG, summary: 'Trocar o próprio telefone (celular com DDD)',
      bodySchema: z.object({ currentPassword: currentPasswordSchema, phone: z.string().trim().min(8, 'Informe o celular com DDD').max(30) }),
      handler: async (context) => {
        const { tenantId, actorId } = actorOf(context);
        sensitiveLimiter.consume(`phone:${actorId}`);
        const changed = await useCases.changePhone.execute({ id: actorId, companyId: tenantId, currentPassword: context.body.currentPassword, phone: context.body.phone }).catch(toAppError);
        return { data: { phone: changed.profile.phone ? formatPhone(changed.profile.phone) : null, isPhoneVerified: changed.profile.phoneVerified === true } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/staff/:id/recovery', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.STAFF_MANAGE, tag: TAG, summary: 'Recuperar o acesso de alguém (troca o e-mail e manda o link de nova senha, e/ou destrava)',
      bodySchema: z.object({ email: z.string().trim().email('E-mail inválido').max(320).optional(), unlock: z.literal(true).optional() })
        .refine((body) => body.email !== undefined || body.unlock === true, { message: 'Informe o novo e-mail ou escolha destravar' }),
      handler: async (context) => {
        const actor = actorOf(context);
        recoveryLimiter.consume(`recovery:${actor.actorId}`);
        const target = await staffUsersService.findProfile({ tenantId: actor.tenantId, staffId: context.params['id'] ?? '' });
        await useCases.recoverAccount.execute({
          id: target.id, companyId: actor.tenantId, actorUserId: actor.actorId, ipAddress: actor.ip,
          ...(context.body.email ? { email: context.body.email.toLowerCase() } : {}), ...(context.body.unlock ? { unlock: true } : {}),
        }).catch(toAppError);
        if (context.body.unlock) await staffUsersService.clearLockout({ tenantId: actor.tenantId, email: target.email });
        return { data: await staffUsersService.findProfile({ tenantId: actor.tenantId, staffId: target.id }) };
      },
    }),
  ];
}

