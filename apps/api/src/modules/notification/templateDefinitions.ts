// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { NotificationModuleConfig } from '@adatechnology/notification-module';

import { BOT_TEXT_DEFINITIONS, BOT_TEXT_KEYS, type BotTextKey } from '@/modules/bot/shared/botTexts.constant';
import { BOT_TEXT_TRANSLATIONS } from '@/modules/bot/shared/botTexts.translations';
import { LOCALE_NATIVE_NAMES, TRANSLATED_SITE_LOCALES } from '@/shared/i18n/siteLocales';

import { buildMailTemplateDefinitions } from '@/modules/mail/mailTemplateDefinitions';

import { STAFF_NOTICE_CHANNEL, STAFF_NOTICE_PUSH_CHANNEL, STAFF_NOTICE_TEMPLATE_KEY, GUEST_NOTICE_TEMPLATE_KEY } from './staffNotification.constant';
import {
  RESERVATION_REPLY_KEY, TEMPLATE_CHANNEL, TEMPLATE_LOCALE, VARIABLE_DETAILS, botTemplateKey, type ReservationReplyStatus,
} from './templates.constant';

export type TemplateDefinition = NonNullable<NotificationModuleConfig['templateDefinitions']>[number];
type TemplateVariableDefinition = TemplateDefinition['variables'][number];

const PLACEHOLDER_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;

function variablesOf(body: string, declared: readonly string[] = []): TemplateVariableDefinition[] {
  const used = [...body.matchAll(PLACEHOLDER_PATTERN)].map((match) => match[1] ?? '');
  const names = [...new Set([...used, ...declared.map((placeholder) => placeholder.replace(/[{}]/g, ''))])];
  return names.map((name) => ({
    name, required: false, example: VARIABLE_DETAILS[name]?.example ?? '', ...(VARIABLE_DETAILS[name] ? { description: VARIABLE_DETAILS[name].description } : {}),
  }));
}

function definitionOf(params: { readonly key: string; readonly label: string; readonly description: string; readonly body: string; readonly placeholders?: readonly string[]; readonly locale?: string }): TemplateDefinition {
  return {
    key: params.key, channel: TEMPLATE_CHANNEL, locale: params.locale ?? TEMPLATE_LOCALE, label: params.label, description: params.description,
    body: params.body, variables: variablesOf(params.body, params.placeholders),
  };
}

const RESERVATION_REPLIES: Readonly<Record<ReservationReplyStatus, { readonly label: string; readonly body: string }>> = {
  confirmed: {
    label: 'Resposta: reserva confirmada',
    body: 'Oi, {{guestFirstName}}! 🎉 Sua reserva *{{reservationCode}}* para {{reservationDates}} está *confirmada*. Estamos te esperando com muito carinho no {{tenantName}}! Qualquer dúvida, é só chamar por aqui.',
  },
  refused: {
    label: 'Resposta: reserva recusada',
    body: 'Oi, {{guestFirstName}}. Infelizmente não temos disponibilidade para {{reservationDates}} 😕 Se quiser, posso te sugerir outras datas. É só me dizer!',
  },
  cancelled: {
    label: 'Resposta: reserva cancelada',
    body: 'Oi, {{guestFirstName}}. Sua reserva *{{reservationCode}}* para {{reservationDates}} foi cancelada. Se precisar de algo, estamos por aqui. 💚',
  },
  pending: {
    label: 'Resposta: pedido recebido',
    body: 'Oi, {{guestFirstName}}! Recebemos seu pedido de reserva *{{reservationCode}}* para {{reservationDates}} 🌿 Estamos conferindo a disponibilidade e já te respondemos.',
  },
};

// What the team sees in the panel bell; the text comes from the event, so the template only carries the two fields.
const STAFF_NOTICE_DEFINITION: TemplateDefinition = {
  key: STAFF_NOTICE_TEMPLATE_KEY, channel: STAFF_NOTICE_CHANNEL, locale: TEMPLATE_LOCALE, label: 'Aviso para a equipe',
  description: 'Item do sino do painel: título e resumo vêm de cada evento (reserva, pedido, conversa).',
  subject: '{{title}}', body: '{{message}}',
  variables: [
    { name: 'title', required: true, example: 'Nova pré-reserva pelo site', description: 'Título do aviso' },
    { name: 'message', required: false, example: 'Maria · Chalé · 12/12 a 14/12 · 3 pessoas', description: 'Resumo do que chegou' },
  ],
};

// Same two fields on the browser push; the link travels in the payload and opens the item when the notice is clicked.
const STAFF_NOTICE_PUSH_DEFINITION: TemplateDefinition = { ...STAFF_NOTICE_DEFINITION, channel: STAFF_NOTICE_PUSH_CHANNEL, label: 'Aviso para a equipe (navegador)', description: 'Aviso no navegador de quem ligou "Avisos no navegador" no sino: título e resumo vêm de cada evento.' };

// The guest's own notices on the phone or browser (the reservation or an order changed): title and text come from each event, in the guest's language.
const GUEST_NOTICE_PUSH_DEFINITION: TemplateDefinition = {
  ...STAFF_NOTICE_DEFINITION, key: GUEST_NOTICE_TEMPLATE_KEY, channel: STAFF_NOTICE_PUSH_CHANNEL, label: 'Aviso para o hóspede (celular e navegador)',
  description: 'Aviso no celular ou navegador do hóspede que ligou "Avisar no navegador" na Minha conta: a reserva ou um pedido mudou de situação.',
};

export const EDITABLE_BOT_TEXT_KEYS: readonly BotTextKey[] = BOT_TEXT_KEYS;

// The same robot texts in the other site languages: a contact who writes in English hears the English version; the label says which language it is.
function buildTranslatedBotTexts(): TemplateDefinition[] {
  return TRANSLATED_SITE_LOCALES.flatMap((locale) => EDITABLE_BOT_TEXT_KEYS.map((key) => definitionOf({
    key: botTemplateKey(key), locale, label: `${BOT_TEXT_DEFINITIONS[key].label} (${LOCALE_NATIVE_NAMES[locale]})`,
    description: `Versão em ${LOCALE_NATIVE_NAMES[locale]}, usada com quem conversa nesse idioma. Sem texto aqui, vale o português. ${BOT_TEXT_DEFINITIONS[key].description}`,
    body: BOT_TEXT_TRANSLATIONS[locale][key], placeholders: BOT_TEXT_DEFINITIONS[key].placeholders,
  })));
}

// Every robot text the runner can render per tenant, plus the reply suggested for each reservation status.
export function buildTemplateDefinitions(): TemplateDefinition[] {
  const botTexts = EDITABLE_BOT_TEXT_KEYS.map((key) => definitionOf({
    key: botTemplateKey(key), label: BOT_TEXT_DEFINITIONS[key].label, description: BOT_TEXT_DEFINITIONS[key].description, body: BOT_TEXT_DEFINITIONS[key].defaultBody, placeholders: BOT_TEXT_DEFINITIONS[key].placeholders,
  }));
  const replies = (Object.keys(RESERVATION_REPLIES) as ReservationReplyStatus[]).map((status) => definitionOf({
    key: RESERVATION_REPLY_KEY[status], label: RESERVATION_REPLIES[status].label,
    description: 'Mensagem sugerida na tela da reserva, antes de enviar ao hóspede.', body: RESERVATION_REPLIES[status].body,
  }));
  return [...botTexts, ...replies, ...buildTranslatedBotTexts(), STAFF_NOTICE_DEFINITION, STAFF_NOTICE_PUSH_DEFINITION, GUEST_NOTICE_PUSH_DEFINITION, ...buildMailTemplateDefinitions()];
}
