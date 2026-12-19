// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { GOOGLE_CALENDAR_KINDS } from './googleCalendar.constant';
import type { GoogleCalendarService } from './googleCalendar.service';
import { GOOGLE_STATE_KIND, type GoogleState } from './googleCalendarState';

const TAG = 'Google Agenda';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const callbackLimiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });
const kindsSchema = z.object({ kinds: z.array(z.enum(GOOGLE_CALENDAR_KINDS as [string, ...string[]])).max(GOOGLE_CALENDAR_KINDS.length) });
const disconnectQuery = z.object({ removeCalendar: z.enum(['true', 'false']).default('false') });

function redirectTo(url: string): { readonly response: Response } {
  return { response: new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store' } }) };
}

// A guest's return (spec 011): the same callback serves both; the signed state says which, and the guest goes back to the site, not the panel.
export type GuestGoogleReturn = {
  readonly parseState: (state: string | undefined) => GoogleState | undefined;
  readonly completeConnect: (params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string | undefined; readonly ip: string }) => Promise<boolean>;
  readonly returnUrl: (isConnected: boolean) => string;
};

type Dependencies = { readonly googleCalendar: GoogleCalendarService; readonly panelOrigin: string; readonly guest?: GuestGoogleReturn | undefined };

// Everything is the person's own (`/v1/me/...`): the company and user always come from the session, never from the request.
export function buildGoogleCalendarRoutes(dependencies: Dependencies): RouteDefinition[] {
  const { googleCalendar, panelOrigin, guest } = dependencies;
  const permission = PERMISSION.RESERVATIONS_MANAGE;
  const own = (context: Parameters<typeof actorOf>[0]): { tenantId: string; userId: string; ip: string } => {
    const actor = actorOf(context);
    return { tenantId: actor.tenantId, userId: actor.actorId, ip: actor.ip };
  };
  return [
    defineRoute({ method: 'GET', path: '/v1/me/google-calendar', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Situação da própria conexão com o Google Agenda e da fila de envio',
      handler: async (context) => ({ data: await googleCalendar.view(own(context)) }) }),
    defineRoute({ method: 'POST', path: '/v1/me/google-calendar/connect', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Endereço do Google para conectar a própria agenda',
      handler: async (context) => ({ data: googleCalendar.startConnect(own(context)) }) }),
    defineRoute({ method: 'PUT', path: '/v1/me/google-calendar/kinds', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Ligar ou desligar os tipos de evento', bodySchema: kindsSchema,
      handler: async (context) => {
        const { tenantId, userId, ip } = own(context);
        await googleCalendar.setKinds({ tenantId, userId, ip, kinds: context.body.kinds as never });
        return { data: await googleCalendar.view({ tenantId, userId }) };
      } }),
    defineRoute({ method: 'POST', path: '/v1/me/google-calendar/reprocess', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Reprocessar os envios que falharam (auditado)',
      handler: async (context) => ({ data: await googleCalendar.reprocess(own(context)) }) }),
    defineRoute({ method: 'POST', path: '/v1/me/google-calendar/jobs/:jobId/retry', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Reprocessar um envio que falhou (auditado)',
      handler: async (context) => {
        const jobId = context.params['jobId'] ?? '';
        if (!UUID_PATTERN.test(jobId)) return { status: 404, data: { error: 'Envio não encontrado' } };
        return { data: await googleCalendar.reprocess({ ...own(context), jobId }) };
      } }),
    defineRoute({ method: 'DELETE', path: '/v1/me/google-calendar', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Desconectar o Google Agenda', querySchema: disconnectQuery,
      handler: async (context) => {
        await googleCalendar.disconnect({ ...own(context), removeCalendar: context.query.removeCalendar === 'true' });
        return { status: 204 };
      } }),
    // The browser returns from Google: no session is needed, the signed state names the person; fail-closed, always back to the profile page.
    defineRoute({ method: 'GET', path: '/v1/google-calendar/oauth/callback', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Volta do Google depois do consentimento',
      handler: async (context) => {
        callbackLimiter.consume(context.ip);
        const code = context.url.searchParams.get('code') ?? undefined;
        const state = context.url.searchParams.get('state') ?? undefined;
        const hasError = context.url.searchParams.get('error') !== null;
        const parsed = guest?.parseState(state);
        if (guest && parsed?.kind === GOOGLE_STATE_KIND.GUEST) {
          return redirectTo(guest.returnUrl(!hasError && await guest.completeConnect({ tenantId: parsed.tenantId, guestAccountId: parsed.subjectId, code, ip: context.ip })));
        }
        const isConnected = !hasError && await googleCalendar.completeConnect({ code, state });
        return redirectTo(`${panelOrigin}/painel/perfil?google=${isConnected ? 'ok' : 'erro'}`);
      } }),
  ];
}
