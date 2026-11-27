// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { UserModule } from '@adatechnology/user-module';
import { z } from 'zod';

import type { Environment } from '@/config/environment';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { ValidationError } from '@/shared/errors/AppError';

const TAG = 'Equipe';
const floodLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const mailLimiter = createRateLimiter({ limit: 5, windowMs: 15 * 60_000 });
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;
const INVALID_LINK_MESSAGE = 'Este link não vale mais. Peça um novo.';

export function buildStaffPasswordResetRoutes(params: { readonly userModule: UserModule; readonly tenantsService: TenantsService; readonly environment: Environment }): RouteDefinition[] {
  const { userModule, tenantsService, environment } = params;
  return [
    defineRoute({
      method: 'POST', path: '/v1/auth/password-reset/request', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedir o link para redefinir a senha do painel (sempre responde 202)',
      bodySchema: z.object({ email: z.string().trim().email('E-mail inválido').max(320) }),
      handler: async (context) => {
        floodLimiter.consume(context.ip);
        mailLimiter.consume(`${context.ip}:${context.body.email.toLowerCase()}`);
        const tenant = await tenantsService.findBySlug(environment.DEFAULT_TENANT_SLUG);
        await userModule.useCases.requestPasswordReset.execute({ email: context.body.email.toLowerCase(), companyId: tenant.id, ipAddress: context.ip });
        return { status: 202 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/auth/password-reset/confirm', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Definir a nova senha do painel com o link recebido',
      bodySchema: z.object({ token: z.string().min(20).max(200), password: z.string().min(PASSWORD_MIN_LENGTH, `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres`).max(PASSWORD_MAX_LENGTH) }),
      handler: async (context) => {
        floodLimiter.consume(context.ip);
        await userModule.useCases.confirmPasswordReset.execute({ rawToken: context.body.token, newPassword: context.body.password })
          .catch(() => { throw new ValidationError(INVALID_LINK_MESSAGE); });
        return { status: 204 };
      },
    }),
  ];
}
