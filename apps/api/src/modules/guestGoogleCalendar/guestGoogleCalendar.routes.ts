// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter, type RateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { isGuestGoogleCalendarEnabled } from '@/modules/tenants/companySwitches';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';

import type { GuestGoogleCalendarService } from './guestGoogleCalendar.service';

const TAG = 'Área do hóspede';
const PATH = '/v1/public/:slug/guests/me/google-calendar';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WINDOW_MS = 10 * 60_000;
const readLimiter = createRateLimiter({ limit: 120, windowMs: WINDOW_MS });
const writeLimiter = createRateLimiter({ limit: 10, windowMs: WINDOW_MS });
// Withdrawing consent is never blocked by the connect limit; this ceiling only stops abuse.
const disconnectLimiter = createRateLimiter({ limit: 60, windowMs: WINDOW_MS });

type Dependencies = {
  readonly guestGoogleCalendar: GuestGoogleCalendarService;
  readonly tenantsService: TenantsService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
  // Applies the company's activation rule (e-mail and phone confirmed) when it is required.
  readonly assertActivated: (principal: GuestPrincipal) => Promise<void>;
};

// "Google Agenda" in Minha conta > Perfil. The company and the guest account come from the session, never from the URL or the body: a guest only ever reaches their own connection.
export function buildGuestGoogleCalendarRoutes({ guestGoogleCalendar, tenantsService, guestOf, assertActivated }: Dependencies): RouteDefinition[] {
  const scopeOf = async (context: RequestContext<unknown, unknown>, limiter: RateLimiter, options: { isActivationRequired?: boolean } = {}) => {
    const principal = await guestOf(context);
    // Revoking access must always work, even for an account that lost its activation.
    if (options.isActivationRequired !== false) await assertActivated(principal);
    limiter.consume(`${principal.guestId}:${context.ip}`);
    return { tenantId: principal.tenantId, guestAccountId: principal.guestId };
  };
  const switchView = async (tenantId: string) => ({ isEnabled: isGuestGoogleCalendarEnabled(await tenantsService.getSiteSettings(tenantId)), isProviderConfigured: guestGoogleCalendar.isProviderConfigured });
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Situação da minha conexão com o Google Agenda (404 quando a empresa não oferece)',
      handler: async (context) => ({ data: await guestGoogleCalendar.view(await scopeOf(context, readLimiter)) }),
    }),
    defineRoute({
      method: 'POST', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Endereço do Google para conectar a minha agenda',
      handler: async (context) => ({ data: await guestGoogleCalendar.startConnect(await scopeOf(context, writeLimiter)) }),
    }),
    defineRoute({
      method: 'DELETE', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Desconectar o Google Agenda: revoga o acesso e apaga a agenda criada',
      handler: async (context) => {
        await guestGoogleCalendar.disconnect({ ...(await scopeOf(context, disconnectLimiter, { isActivationRequired: false })), ip: context.ip });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/reprocess`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Reenviar o que falhou e conferir todas as minhas reservas no Google Agenda (auditado)',
      handler: async (context) => ({ data: await guestGoogleCalendar.reprocess({ ...(await scopeOf(context, writeLimiter)), ip: context.ip }) }),
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/jobs/:jobId/retry`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Reenviar um item que falhou (auditado)',
      handler: async (context) => {
        const scope = await scopeOf(context, writeLimiter);
        const jobId = context.params['jobId'] ?? '';
        if (!UUID_PATTERN.test(jobId)) throw new NotFoundError('Envio');
        return { data: await guestGoogleCalendar.reprocess({ ...scope, jobId, ip: context.ip }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/company/guest-google-calendar', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Empresa', summary: 'Se o hóspede pode conectar o próprio Google Agenda',
      handler: async (context) => ({ data: await switchView(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/company/guest-google-calendar', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Empresa', summary: 'Ligar ou desligar o Google Agenda do hóspede',
      bodySchema: z.object({ isEnabled: z.boolean() }),
      handler: async (context) => {
        const actor = actorOf(context);
        await tenantsService.mutateSiteSettings({ ...actor, auditAction: AUDIT_ACTION.COMPANY_GUEST_GOOGLE_CALENDAR_CHANGED, describeChange: ({ after }) => ({ isEnabled: after.guestGoogleCalendar?.isEnabled === true }),
          mutate: async (current) => ({ ...current, guestGoogleCalendar: { isEnabled: context.body.isEnabled } }) });
        if (!context.body.isEnabled) await guestGoogleCalendar.forgetAllOfCompany(actor.tenantId);
        return { data: await switchView(actor.tenantId) };
      },
    }),
  ];
}
