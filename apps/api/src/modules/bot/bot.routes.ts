// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { BotSettingsService } from './botSettings.service';
import { WHATSAPP_CHOICE_LIMIT } from './shared/menuActions.constant';

const TAG = 'Robô';
const permission = PERMISSION.BOT_MANAGE;

const faqSchema = z.object({
  question: z.string().trim().min(3, 'Escreva a pergunta').max(200),
  answer: z.string().trim().min(1, 'Escreva a resposta').max(WHATSAPP_CHOICE_LIMIT.BODY),
  keywords: z.array(z.string().trim().min(1).max(60)).min(1, 'Informe ao menos uma palavra-chave').max(30),
  isActive: z.boolean().default(true),
  position: z.number().int().min(0).max(1000).default(0),
});

export type BuildBotRoutesParams = {
  readonly botSettings: BotSettingsService;
  // The robot's FAQ keyword routes live in the flow graphs; they are rewritten after every FAQ change.
  readonly onFaqChanged: (tenantId: string) => Promise<void>;
};

export function buildBotRoutes(params: BuildBotRoutesParams): RouteDefinition[] {
  const { botSettings, onFaqChanged } = params;
  const idOf = (params: Readonly<Record<string, string>>): string => params['id'] ?? '';
  return [
    defineRoute({
      method: 'GET', path: '/v1/bot/faq', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Perguntas frequentes',
      handler: async (context) => ({ data: await botSettings.listFaq({ tenantId: actorOf(context).tenantId }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/bot/faq', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Criar pergunta frequente',
      bodySchema: faqSchema,
      handler: async (context) => {
        const faq = await botSettings.createFaq({ ...actorOf(context), input: context.body });
        await onFaqChanged(actorOf(context).tenantId);
        return { status: 201, data: faq };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/bot/faq/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar pergunta frequente',
      bodySchema: faqSchema,
      handler: async (context) => {
        const faq = await botSettings.updateFaq({ ...actorOf(context), id: idOf(context.params), input: context.body });
        await onFaqChanged(actorOf(context).tenantId);
        return { data: faq };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/bot/faq/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Excluir pergunta frequente',
      handler: async (context) => {
        await botSettings.removeFaq({ ...actorOf(context), id: idOf(context.params) });
        await onFaqChanged(actorOf(context).tenantId);
        return { status: 204 };
      },
    }),
  ];
}
