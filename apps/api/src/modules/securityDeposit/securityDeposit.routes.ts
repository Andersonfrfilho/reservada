// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';

import { DISPUTE_EVIDENCE_PATH, type DisputeEvidenceService } from './disputeEvidence.service';
import { SECURITY_DEPOSIT_TERM_PATH } from './securityDeposit.constant';
import type { SecurityDepositService } from './securityDeposit.service';

const TAG = 'Caução';
const TERM_HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-disposition': 'inline', 'content-type': 'text/plain; charset=utf-8' } as const;
const EVIDENCE_HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'referrer-policy': 'no-referrer' } as const;
const termLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const acceptLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const acceptSchema = z.object({ termVersion: z.string().trim().min(1).max(64) });

export function buildSecurityDepositStaffRoutes({ securityDeposit, disputeEvidence }: {
  readonly securityDeposit: Pick<SecurityDepositService, 'staffView' | 'openTerm'>;
  readonly disputeEvidence: Pick<DisputeEvidenceService, 'linkFor' | 'open'>;
}): RouteDefinition[] {
  return [
    // The owner's card dispute dossier: a 5-minute signed link (the panel keeps its token in memory, so a new tab cannot carry it), recorded in the history.
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/dispute-evidence/link', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Link do dossiê de contestação da reserva (para salvar em PDF e enviar à Stripe)',
      handler: async (context) => ({ data: { url: await disputeEvidence.linkFor({ actor: actorOf(context), reservationId: context.params['id'] ?? '' }) } }),
    }),
    defineRoute({
      method: 'GET', path: `${DISPUTE_EVIDENCE_PATH}/:token`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Dossiê de contestação por link assinado',
      handler: async (context) => {
        const html = await disputeEvidence.open(context.params['token'] ?? '');
        if (html === undefined) throw new NotFoundError('Dossiê');
        return { response: new Response(html, { status: 200, headers: EVIDENCE_HEADERS }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/security-deposit', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Caução da reserva e a prova do aceite do termo',
      handler: async (context) => ({ data: await securityDeposit.staffView({ tenantId: actorOf(context).tenantId, reservationId: context.params['id'] ?? '' }) }),
    }),
    // The signed link opens the accepted text without a session (the token is the permission, 5 minutes); a bad or old token is a plain 404.
    defineRoute({
      method: 'GET', path: `${SECURITY_DEPOSIT_TERM_PATH}/:token`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Texto exato do termo de caução aceito, por link assinado',
      handler: async (context) => {
        const bytes = await securityDeposit.openTerm(context.params['token'] ?? '');
        if (!bytes) throw new NotFoundError('Termo');
        return { response: new Response(new Uint8Array(bytes), { status: 200, headers: TERM_HEADERS }) };
      },
    }),
  ];
}

export function buildGuestSecurityDepositRoutes(dependencies: {
  readonly securityDeposit: Pick<SecurityDepositService, 'publicTerm' | 'guestView' | 'acceptAsGuest'>;
  readonly tenantOf: (context: RequestContext<unknown, unknown>) => Promise<{ readonly id: string }>;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
}): RouteDefinition[] {
  const { securityDeposit, tenantOf, guestOf } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/security-deposit-term', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Termo de caução em vigor (para quem reserva dentro do prazo de cancelamento)',
      handler: async (context) => {
        termLimiter.consume(context.ip);
        return { data: await securityDeposit.publicTerm((await tenantOf(context)).id) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/security-deposit', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Caução da minha reserva e o termo a aceitar',
      handler: async (context) => {
        const principal = await guestOf(context);
        termLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await securityDeposit.guestView({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '' }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/:code/security-deposit/acceptance', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Aceitar o termo de caução da minha reserva', bodySchema: acceptSchema,
      handler: async (context) => {
        const principal = await guestOf(context);
        acceptLimiter.consume(`${context.ip}:${principal.guestId}`);
        const view = await securityDeposit.acceptAsGuest({
          tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '', version: context.body.termVersion, ip: context.ip,
          userAgent: context.request.headers.get('user-agent') ?? undefined,
        });
        return { data: view };
      },
    }),
  ];
}
