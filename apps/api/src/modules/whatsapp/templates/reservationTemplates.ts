// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { LIVE_RESERVATION_STATUSES } from '@/modules/reservations/reservation.types';
import type { SiteLocale } from '@/shared/i18n/siteLocales';
import { describeIsoDate } from '@/shared/time/dates';

// WhatsApp templates the team may send about a reservation when the 24 h window is closed. Each one must be approved by
// Meta under the same name and language in the company's WhatsApp account; the team sends them by hand and the platform sends the
// "request received" ones by itself for a request from the site (all charged by Meta).
export type ReservationTemplateSubject = {
  readonly guestName: string; readonly code: string; readonly status: string; readonly checkIn: string; readonly checkOut: string | null;
  // 'quote' or 'reservation'; absent is read as a reservation.
  readonly requestType?: string | undefined;
};

export type ReservationTemplate = {
  readonly name: string;
  readonly label: string;
  readonly languageCode: string;
  // Body as submitted to Meta: {{1}}…{{n}} in order.
  readonly body: string;
  readonly parametersOf: (subject: ReservationTemplateSubject) => readonly string[] | undefined;
};

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

export const HOLD_EXPIRED_TEMPLATE = 'reserva_prereserva_expirada';

// The same Meta template name in one language per site locale ({{1}} first name, {{2}} reservation code); docs/whatsapp/templates/reserva_prereserva_expirada.md.
export const HOLD_EXPIRED_VARIANTS: Readonly<Record<SiteLocale, { readonly languageCode: string; readonly body: string }>> = {
  'pt-BR': { languageCode: 'pt_BR', body: 'Oi, {{1}}! O prazo da sua pré-reserva *{{2}}* terminou e as datas voltaram a ficar livres. Se ainda quiser, responda esta mensagem que te ajudamos a reservar de novo.' },
  en: { languageCode: 'en_US', body: 'Hi, {{1}}! The deadline for your pre-reservation *{{2}}* has passed and the dates are available again. If you still want them, reply to this message and we will help you book again.' },
  es: { languageCode: 'es', body: '¡Hola, {{1}}! Venció el plazo de tu prerreserva *{{2}}* y las fechas volvieron a quedar libres. Si todavía las quieres, responde este mensaje y te ayudamos a reservar de nuevo.' },
  'zh-CN': { languageCode: 'zh_CN', body: '您好，{{1}}！您的预订 *{{2}}* 的保留期限已到，日期已重新开放。如果您仍想预订，请回复此消息，我们来帮您重新预订。' },
};

export const RESERVATION_TEMPLATES: readonly ReservationTemplate[] = [
  {
    name: 'reserva_recebida',
    label: 'Pedido de reserva recebido',
    languageCode: 'pt_BR',
    body: 'Oi, {{1}}! Recebemos seu pedido de reserva *{{2}}* para {{3}} a {{4}} 🌿 Estamos conferindo a disponibilidade e já te respondemos.',
    // A stay still waiting for the team: the text names an arrival and a departure and says it is being checked.
    parametersOf: (subject) => (subject.checkOut && subject.status === 'pending' && subject.requestType !== 'quote'
      ? [firstName(subject.guestName), subject.code, describeIsoDate(subject.checkIn), describeIsoDate(subject.checkOut)] : undefined),
  },
  {
    name: 'orcamento_recebido',
    label: 'Pedido de orçamento recebido',
    languageCode: 'pt_BR',
    body: 'Oi, {{1}}! Recebemos seu pedido de orçamento *{{2}}* para {{3}} 🌿 Todas as informações do pedido estão aqui. Nossa equipe prepara a proposta e entra em contato por aqui para combinar o pagamento.',
    // Only a quote still waiting for the proposal.
    parametersOf: (subject) => (subject.requestType === 'quote' && subject.status === 'pending'
      ? [firstName(subject.guestName), subject.code, describeIsoDate(subject.checkIn)] : undefined),
  },
  {
    name: 'reserva_confirmada',
    label: 'Reserva confirmada',
    languageCode: 'pt_BR',
    body: 'Oi, {{1}}! Sua reserva *{{2}}* para {{3}} a {{4}} está confirmada ✅ Qualquer dúvida, é só responder esta mensagem.',
    parametersOf: (subject) => (subject.checkOut && subject.status === 'confirmed'
      ? [firstName(subject.guestName), subject.code, describeIsoDate(subject.checkIn), describeIsoDate(subject.checkOut)] : undefined),
  },
  {
    name: 'reserva_data_indisponivel',
    label: 'Datas indisponíveis',
    languageCode: 'pt_BR',
    body: 'Oi, {{1}}! As datas {{2}} a {{3}} do seu pedido *{{4}}* não estão disponíveis. Responda esta mensagem que te ajudamos a encontrar outra data.',
    parametersOf: (subject) => (subject.checkOut && subject.status === 'refused'
      ? [firstName(subject.guestName), describeIsoDate(subject.checkIn), describeIsoDate(subject.checkOut), subject.code] : undefined),
  },
  {
    name: HOLD_EXPIRED_TEMPLATE,
    label: 'Prazo da pré-reserva encerrado',
    languageCode: HOLD_EXPIRED_VARIANTS['pt-BR'].languageCode,
    body: HOLD_EXPIRED_VARIANTS['pt-BR'].body,
    parametersOf: (subject) => (subject.status === 'expired' ? [firstName(subject.guestName), subject.code] : undefined),
  },
  {
    name: 'atendimento_pendente',
    label: 'Pedido em aberto (retomar o atendimento)',
    languageCode: 'pt_BR',
    body: 'Oi, {{1}}! Seu pedido *{{2}}* ainda está em aberto com a gente. Responda esta mensagem para continuarmos o atendimento.',
    parametersOf: (subject) => (subject.status === 'pending' ? [firstName(subject.guestName), subject.code] : undefined),
  },
  {
    name: 'lembrete_chegada',
    label: 'Lembrete da chegada',
    languageCode: 'pt_BR',
    body: 'Oi, {{1}}! Sua estadia começa em {{2}} 🌿 Se precisar de algo antes da chegada, é só responder esta mensagem.',
    parametersOf: (subject) => (subject.checkOut && LIVE_RESERVATION_STATUSES.some((status) => status === subject.status) ? [firstName(subject.guestName), describeIsoDate(subject.checkIn)] : undefined),
  },
];

// Templates that need no reservation: any conversation with the 24 h window closed can be reopened with one of them (a contact who
// asked for the team and went quiet had nothing to offer before). They are filled from the contact alone.
export type ConversationTemplateSubject = { readonly contactName: string | null };

export type ConversationTemplate = Omit<ReservationTemplate, 'parametersOf'> & {
  readonly parametersOf: (subject: ConversationTemplateSubject) => readonly string[];
};

const PENDING_SERVICE_TOPIC = 'de atendimento';
const NAME_FALLBACK = 'tudo bem';

// First name only, without emoji or symbols (a WhatsApp profile name like "Ana 💚"); nothing left = a neutral greeting.
function greetingName(contactName: string | null): string {
  const words = (contactName ?? '').replace(/[^\p{L}\p{M}'-]+/gu, ' ').split(' ').filter((word) => /\p{L}/u.test(word));
  return words[0] ?? NAME_FALLBACK;
}

export const CONVERSATION_TEMPLATES: readonly ConversationTemplate[] = [
  {
    name: 'retomar_atendimento',
    label: 'Retomar a conversa',
    languageCode: 'pt_BR',
    body: 'Olá! Aqui é a nossa equipe de atendimento 🌿 Ficou uma conversa em aberto com a gente. Responda esta mensagem para continuarmos o seu atendimento.',
    parametersOf: () => [],
  },
  {
    // The approved "pending request" template, reused without a reservation: {{2}} names the conversation itself.
    name: 'atendimento_pendente',
    label: 'Atendimento em aberto (retomar a conversa)',
    languageCode: 'pt_BR',
    body: 'Oi, {{1}}! Seu pedido *{{2}}* ainda está em aberto com a gente. Responda esta mensagem para continuarmos o atendimento.',
    parametersOf: (subject) => [greetingName(subject.contactName), PENDING_SERVICE_TOPIC],
  },
];

// Options for a conversation: the ones already offered for its reservation (same name) are left out.
export function conversationTemplateOptions(subject: ConversationTemplateSubject, taken: ReadonlySet<string> = new Set()): ReservationTemplateOption[] {
  return CONVERSATION_TEMPLATES.filter((template) => !taken.has(template.name)).map((template) => ({
    name: template.name, label: template.label, preview: fillTemplate({ body: template.body, parameters: template.parametersOf(subject) }),
  }));
}

export function fillTemplate(params: { readonly body: string; readonly parameters: readonly string[] }): string {
  return params.body.replace(/\{\{(\d+)\}\}/g, (match, index: string) => params.parameters[Number(index) - 1] ?? match);
}

export type ReservationTemplateOption = { readonly name: string; readonly label: string; readonly preview: string };

export function templateOptionsFor(subject: ReservationTemplateSubject): ReservationTemplateOption[] {
  return RESERVATION_TEMPLATES.flatMap((template) => {
    const parameters = template.parametersOf(subject);
    return parameters ? [{ name: template.name, label: template.label, preview: fillTemplate({ body: template.body, parameters }) }] : [];
  });
}
