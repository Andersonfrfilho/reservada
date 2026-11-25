// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { MenuAction, ReservationChannel, ReservationKind, ReservationStatus, OrderStatus, Role, ConversationMode } from '@/api/types';

export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
export const WEEKDAY_LONG = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'] as const;

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  pending: 'Pré-reserva', confirmed: 'Confirmada', refused: 'Recusada', cancelled: 'Cancelada',
};
export const RESERVATION_STATUS_TONE: Record<ReservationStatus, string> = {
  pending: 'amber', confirmed: 'green', refused: 'red', cancelled: 'gray',
};
export const CHANNEL_LABEL: Record<ReservationChannel, string> = { whatsapp: 'WhatsApp', site: 'Site', panel: 'Painel' };
export const KIND_LABEL: Record<ReservationKind, string> = { lodging: 'Hospedagem', event: 'Evento' };
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Aguardando', confirmed: 'Confirmado', cancelled: 'Cancelado', delivered: 'Entregue',
};
export const ORDER_STATUS_TONE: Record<OrderStatus, string> = {
  pending: 'amber', confirmed: 'teal', cancelled: 'gray', delivered: 'green',
};
export const ROLE_LABEL: Record<Role, string> = { owner: 'Dono', manager: 'Gerente', front_desk: 'Recepção' };
export const MODE_LABEL: Record<ConversationMode, string> = {
  bot: 'Robô', waiting_human: 'Aguardando atendente', human: 'Em atendimento',
};
export const MODE_TONE: Record<ConversationMode, string> = { bot: 'gray', waiting_human: 'amber', human: 'teal' };

export const MENU_ACTION_LABEL: Record<MenuAction, string> = {
  lodging_packages: 'Pacotes de hospedagem',
  event_packages: 'Pacotes de eventos',
  restaurant_menu: 'Cardápio do restaurante',
  advance_order: 'Pedido antecipado',
  reservation_request: 'Pedido de reserva',
  faq: 'Dúvidas frequentes',
  human: 'Falar com atendente',
  text_reply: 'Resposta de texto',
};

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  'staff.login': 'Entrou no painel',
  'staff.login_failed': 'Tentativa de entrada recusada',
  'staff.locked': 'Conta bloqueada por tentativas',
  'staff.created': 'Criou um usuário',
  'staff.updated': 'Alterou um usuário',
  'staff.deactivated': 'Desativou um usuário',
  'conversation.taken_over': 'Assumiu uma conversa',
  'conversation.released': 'Devolveu uma conversa ao robô',
  'reservation.created': 'Registrou uma reserva',
  'reservation.updated': 'Editou uma reserva',
  'reservation.status_changed': 'Mudou o status de uma reserva',
  'order.status_changed': 'Mudou o status de um pedido',
  'package.price_changed': 'Mudou o preço de um pacote',
  'menu_item.price_changed': 'Mudou o preço de um prato',
  'bot.settings_changed': 'Alterou o robô (textos, menu ou dúvidas)',
  'site.settings_changed': 'Alterou redes, Pixel, Google ou aviso do site',
  'business_hours.changed': 'Alterou o horário de atendimento',
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABEL[action] ?? action.replace(/[._]/g, ' ');
}
