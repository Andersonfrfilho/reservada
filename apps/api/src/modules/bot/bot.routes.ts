// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { BotSettingsService } from './botSettings.service';
import { MENU_OPTION_ACTIONS, WHATSAPP_CHOICE_LIMIT } from './shared/menuActions.constant';

const TAG = 'Robô';
const permission = PERMISSION.BOT_MANAGE;

const menuOptionSchema = z.object({
  title: z.string().trim().min(1, 'Informe o título').max(WHATSAPP_CHOICE_LIMIT.LIST_ROW_TITLE, `Até ${WHATSAPP_CHOICE_LIMIT.LIST_ROW_TITLE} caracteres`),
  description: z.string().trim().max(WHATSAPP_CHOICE_LIMIT.LIST_ROW_DESCRIPTION, `Até ${WHATSAPP_CHOICE_LIMIT.LIST_ROW_DESCRIPTION} caracteres`).default(''),
  action: z.enum(MENU_OPTION_ACTIONS as [string, ...string[]]).transform((value) => value as (typeof MENU_OPTION_ACTIONS)[number]),
  replyText: z.string().trim().max(WHATSAPP_CHOICE_LIMIT.BODY).default(''),
  position: z.number().int().min(0).max(1000).default(0),
  isPaused: z.boolean().default(false),
}).refine((value) => value.action !== 'text_reply' || value.replyText.length > 0, { message: 'Escreva a resposta desta opção', path: ['replyText'] });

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
      method: 'GET', path: '/v1/bot/texts', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Textos do robô',
      handler: async (context) => ({ data: await botSettings.listTexts(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/bot/texts/:key', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar texto',
      bodySchema: z.object({ body: z.string().max(WHATSAPP_CHOICE_LIMIT.BODY, 'Até 1024 caracteres') }),
      handler: async (context) => ({ data: await botSettings.updateText({ ...actorOf(context), key: context.params['key'] ?? '', body: context.body.body }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/bot/texts/:key/restore', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Restaurar texto padrão',
      handler: async (context) => ({ data: await botSettings.restoreText({ ...actorOf(context), key: context.params['key'] ?? '' }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/bot/menu-options', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Opções do menu',
      handler: async (context) => ({ data: await botSettings.listMenuOptions({ tenantId: actorOf(context).tenantId }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/bot/menu-options', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Criar opção do menu',
      bodySchema: menuOptionSchema,
      handler: async (context) => ({ status: 201, data: await botSettings.createMenuOption({ ...actorOf(context), input: context.body }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/bot/menu-options/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar opção do menu',
      bodySchema: menuOptionSchema,
      handler: async (context) => ({ data: await botSettings.updateMenuOption({ ...actorOf(context), id: idOf(context.params), input: context.body }) }),
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/bot/menu-options/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Excluir opção do menu',
      handler: async (context) => {
        await botSettings.removeMenuOption({ ...actorOf(context), id: idOf(context.params) });
        return { status: 204 };
      },
    }),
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
