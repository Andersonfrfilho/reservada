// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { STICKER_MODE, STICKER_STYLE } from './welcomeSticker.constant';
import type { WelcomeStickerService } from './welcomeSticker.service';

const TAG = 'Robô';
const permission = PERMISSION.BOT_MANAGE;

const settingsSchema = z.object({
  isEnabled: z.boolean(),
  sendMode: z.enum([STICKER_MODE.FIRST_CONTACT, STICKER_MODE.EVERY_SESSION]),
  style: z.enum([STICKER_STYLE.LIGHT, STICKER_STYLE.OUTLINE, STICKER_STYLE.ORIGINAL, STICKER_STYLE.AVATAR]).optional(),
  assistantName: z.string().trim().max(40).optional(),
  isFabPeekEnabled: z.boolean().optional(),
});

export function buildWelcomeStickerRoutes({ welcomeSticker }: { readonly welcomeSticker: WelcomeStickerService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/bot/welcome-sticker', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Figurinha de boas-vindas: ajustes e prévia',
      handler: async (context) => ({ data: await welcomeSticker.view(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/bot/welcome-sticker', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Ligar, desligar e escolher quando enviar a figurinha',
      bodySchema: settingsSchema,
      handler: async (context) => ({ data: await welcomeSticker.update({ ...actorOf(context), ...context.body }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/bot/welcome-sticker/regenerate', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Gerar a figurinha de novo a partir da marca',
      handler: async (context) => ({ data: await welcomeSticker.regenerate(actorOf(context)) }),
    }),
  ];
}
