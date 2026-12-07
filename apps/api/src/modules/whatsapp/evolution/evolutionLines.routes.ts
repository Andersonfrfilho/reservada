// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { readProfilePhoto } from '../profile/profileImage';

import type { EvolutionLinesService } from './evolutionLines.service';

const TAG = 'WhatsApp';
const PATH = '/v1/whatsapp/evolution-lines';
const NO_STORE_HEADERS = { 'cache-control': 'no-store' } as const;
// Each call reaches the Evolution server: creating lines is rare, the QR is refreshed every few seconds while the owner scans.
const createLimiter = createRateLimiter({ limit: 5, windowMs: 60_000 });
const qrLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });

const profileNameSchema = z.object({ name: z.string().trim().min(2, 'Escreva o nome').max(25, 'O nome do WhatsApp tem no máximo 25 caracteres') });
const createBodySchema = z.object({ label: z.string().trim().min(2, 'Dê um nome à linha (ex.: Pós-venda)').max(60) });

export function buildEvolutionLinesRoutes({ evolutionLines }: { readonly evolutionLines: EvolutionLinesService }): RouteDefinition[] {
  const permission = PERMISSION.BOT_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Linhas de pós-venda (Evolution) com o estado de cada uma',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        if (!evolutionLines.isConfigured) return { data: { isConfigured: false, lines: [] } };
        return { data: { isConfigured: true, lines: await evolutionLines.list(tenantId) } };
      },
    }),
    defineRoute({
      method: 'POST', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Criar uma linha de pós-venda (depois é só ler o QR code)', bodySchema: createBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        createLimiter.consume(actor.actorId);
        return { response: Response.json({ data: await evolutionLines.create({ actor, label: context.body.label }) }, { status: 201 }) };
      },
    }),
    defineRoute({
      method: 'GET', path: `${PATH}/:lineId/qr-code`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'QR code para conectar a linha (vale por poucos segundos; a tela renova)',
      handler: async (context) => {
        const actor = actorOf(context);
        qrLimiter.consume(actor.actorId);
        const data = await evolutionLines.qrCode({ tenantId: actor.tenantId, lineId: context.params['lineId'] ?? '' });
        return { response: Response.json({ data }, { headers: NO_STORE_HEADERS }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: `${PATH}/:lineId/profile-name`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Trocar o nome do WhatsApp da linha', bodySchema: profileNameSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        createLimiter.consume(actor.actorId);
        return { data: await evolutionLines.updateProfile({ actor, lineId: context.params['lineId'] ?? '', name: context.body.name }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: `${PATH}/:lineId/profile-photo`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, multipart: true, summary: 'Trocar a foto do WhatsApp da linha (JPG ou PNG, até 5 MB, campo "file")',
      handler: async (context) => {
        const actor = actorOf(context);
        createLimiter.consume(actor.actorId);
        const photo = await readProfilePhoto(context.formData?.get('file'));
        return { data: await evolutionLines.updateProfile({ actor, lineId: context.params['lineId'] ?? '', photo }) };
      },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/:lineId/disconnect`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Desconectar o celular da linha',
      handler: async (context) => ({ data: await evolutionLines.disconnect({ actor: actorOf(context), lineId: context.params['lineId'] ?? '' }) }),
    }),
  ];
}
