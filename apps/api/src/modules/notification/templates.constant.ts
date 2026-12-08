// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BotTextKey } from '@/modules/bot/shared/botTexts.constant';

export const TEMPLATE_CHANNEL = 'whatsapp';
export const TEMPLATE_LOCALE = 'pt-BR';

const BOT_TEMPLATE_PREFIX = 'bot.';
const BOT_TEXT_VARIABLE_PREFIX = 'botText_';

export function botTemplateKey(key: BotTextKey): string {
  return `${BOT_TEMPLATE_PREFIX}${key}`;
}

// Name of the flow variable that carries a text into the graph nodes: `{{botText_welcome}}`.
export function botTextVariable(key: BotTextKey): string {
  return `${BOT_TEXT_VARIABLE_PREFIX}${key}`;
}

// These texts cite what the guest just did (dish, order code); the actions render them from the flow context.
export const CONTEXT_BOT_TEXT_KEYS: readonly BotTextKey[] = [
  'contingency_reply', 'flow_timeout_closing',
  'order_ask_quantity', 'order_confirmed', 'price_no_match', 'package_none_fit_alternative', 'package_dates_unavailable', 'on_call_contact', 'reservation_confirmed', 'reservation_hold_expired', 'coupon_already_used', 'reservation_cancel_blocked',
  'date_confirm_checkin', 'date_confirm_checkout', 'date_confirm_event', 'date_confirm_order', 'date_confirm_table', 'date_holiday', 'date_commemorative', 'date_stay_nights',
  'menu_my_reservation_one', 'my_reschedule_intro', 'my_reschedule_too_late', 'my_reschedule_limit', 'my_reschedule_invalid', 'my_reschedule_done',
];

export const RESERVATION_REPLY_KEY = {
  confirmed: 'reservation.reply.confirmed',
  refused: 'reservation.reply.refused',
  cancelled: 'reservation.reply.cancelled',
  pending: 'reservation.reply.pending',
} as const;
export type ReservationReplyStatus = keyof typeof RESERVATION_REPLY_KEY;

export const VARIABLE_DETAILS: Readonly<Record<string, { readonly description: string; readonly example: string }>> = {
  contactFirstName: { description: 'Primeiro nome de quem conversa', example: 'Maria' },
  tenantName: { description: 'Nome do estabelecimento', example: 'Reservada' },
  onCallLabel: { description: 'Nome do contato de plantão (Robô > Plantão)', example: 'o plantão' },
  companyName: { description: 'Nome da empresa (o mesmo de {{tenantName}})', example: 'Reservada' },
  assistantName: { description: 'Nome do assistente virtual (Robô > Figurinha); vazio sem nome', example: 'Sofia' },
  assistantIntro: { description: 'Apresentação do assistente: com nome "Sofia, o assistente virtual", sem nome "o assistente virtual"', example: 'Sofia, o assistente virtual' },
  horarioFrase: { description: 'Horário da equipe em uma frase', example: 'de segunda a sábado, das 8h às 18h' },
  retornoEquipe: { description: 'Quando a equipe volta (vazio dentro do horário)', example: 'Como hoje é domingo, retornamos amanhã às 8h.' },
  businessHoursText: { description: 'Horário de atendimento cadastrado', example: 'de segunda a sexta, das 8h às 18h' },
  horarioAtendimento: { description: 'Horário da equipe, resumido (dias, pausas e datas especiais)', example: 'Seg a sex: 8h–12h e 14h–18h · Sáb: 8h–18h · Dom: fechado' },
  statusAgora: { description: 'Se a equipe está atendendo agora ou quando volta', example: 'Estamos atendendo agora 🟢' },
  orderItemName: { description: 'Nome do prato escolhido', example: 'Galinhada' },
  orderCode: { description: 'Código do pedido antecipado', example: 'PED-1042' },
  reservationCode: { description: 'Código da reserva', example: 'RES-2031' },
  holdDeadline: { description: 'Prazo para pagar o sinal da reserva', example: '05/12 às 14:30' },
  depositAmount: { description: 'Valor do sinal da reserva', example: 'R$ 1.000,00' },
  totalAmount: { description: 'Valor total da reserva', example: 'R$ 2.000,00' },
  guestFirstName: { description: 'Primeiro nome do hóspede', example: 'Maria' },
  bookingUrl: { description: 'Link do site para fazer uma nova reserva', example: 'https://reservada.exemplo.com.br/reservas' },
  reservationClaimUrl: { description: 'Link de uso único para ligar a reserva à conta do hóspede no site', example: 'https://reservada.exemplo.com.br/reservas/conta?vincular=…' },
  menuUrl: { description: 'Link do cardápio no site', example: 'https://reservada.exemplo.com.br/reservas/cardapio' },
  guestAreaUrl: { description: 'Link da Área do hóspede no site', example: 'https://reservada.exemplo.com.br/reservas/conta' },
  catalogUrl: { description: 'Link da vitrine de produtos no site', example: 'https://reservada.exemplo.com.br/reservas/produtos' },
  capacity: { description: 'Quantas pessoas o pacote comporta', example: '60' },
  agesLabel: { description: 'Idades das crianças como a pessoa as escreveu, ex.: 6 e 9 anos', example: '6 e 9 anos' },
  childrenCount: { description: 'Quantas crianças a reserva tem (uma idade para cada)', example: '2' },
  maximumAge: { description: 'Maior idade que ainda conta como criança', example: '17' },
  reservationDates: { description: 'Datas da reserva', example: '12/12 a 14/12' },
  packageName: { description: 'Nome do pacote da reserva', example: 'Casa do Lago' },
  newDates: { description: 'Novas datas da reserva, depois da troca', example: 'sexta-feira, 11/12 a domingo, 13/12' },
  statusWord: { description: 'Situação da reserva em palavras', example: 'aguardando a confirmação da equipe' },
  minimumDays: { description: 'Dias de antecedência exigidos para trocar a data', example: '2' },
  daysWord: { description: '"dia" ou "dias", conforme a antecedência', example: 'dias' },
  maximumChanges: { description: 'Quantas trocas de data cada reserva permite', example: '2' },
  changesWord: { description: '"troca" ou "trocas", conforme o limite', example: 'trocas' },
  reason: { description: 'Motivo da recusa das datas', example: 'A saída precisa ser depois da entrada' },
};
