// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { OrderChannel, ReservationChannel, ReservationKind, ReservationStatus, OrderStatus, Role } from '@/api/types';

export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
export const WEEKDAY_LONG = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'] as const;

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  pending: 'Reserva', awaiting_payment: 'Aguardando pagamento', payment_confirming: 'Em confirmação', confirmed: 'Confirmada', expired: 'Expirada', refused: 'Recusada', cancelled: 'Cancelada',
};
export const RESERVATION_STATUS_TONE: Record<ReservationStatus, string> = {
  pending: 'amber', awaiting_payment: 'peach', payment_confirming: 'teal', confirmed: 'green', expired: 'gray', refused: 'red', cancelled: 'gray',
};
// One short sentence per status, for the tooltip of the status pill.
export const RESERVATION_STATUS_DESCRIPTION: Record<ReservationStatus, string> = {
  pending: 'Pedido recebido: a equipe ainda precisa confirmar ou recusar. Sem pagamento antecipado.',
  awaiting_payment: 'Reserva: as datas ficam bloqueadas até o prazo para pagar. Sem pagamento, expira sozinha.',
  payment_confirming: 'Pagamento aprovado, aguardando a compensação (Pix confirma ao receber, boleto leva de 1 a 3 dias úteis, cartão espera a operadora). As datas seguem bloqueadas.',
  confirmed: 'Reserva confirmada: as datas estão garantidas.',
  expired: 'O prazo para pagar terminou e as datas foram liberadas.',
  refused: 'A equipe recusou este pedido. Avise a pessoa e ofereça outra data.',
  cancelled: 'Reserva cancelada e datas liberadas. Se houve pagamento, confira o estorno.',
};
export const CHANNEL_LABEL: Record<ReservationChannel, string> = { whatsapp: 'WhatsApp', site: 'Site', panel: 'Painel', ota: 'Portal' };
export const BILLING_LABEL: Record<'person' | 'company', string> = { person: 'Pessoa', company: 'Empresa' };
export const KIND_LABEL: Record<ReservationKind, string> = { lodging: 'Hospedagem', event: 'Evento', restaurant: 'Mesa' };
export const KIND_TONE: Record<ReservationKind, string> = { lodging: 'teal', event: 'outline', restaurant: 'solid' };
export const ORDER_CHANNEL_LABEL: Record<OrderChannel, string> = { whatsapp: 'WhatsApp', site: 'Site' };
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Aguardando', confirmed: 'Confirmado', cancelled: 'Cancelado', delivered: 'Entregue',
};
export const ORDER_STATUS_TONE: Record<OrderStatus, string> = {
  pending: 'amber', confirmed: 'teal', cancelled: 'gray', delivered: 'green',
};
// Where an order's money stands: paid at the restaurant (the default), waiting for the guest's online payment, or paid online.
export const ORDER_PAYMENT_LABEL = { on_site: 'No restaurante', awaiting_payment: 'Aguardando pagamento', paid: 'Pago online' } as const;
export const ORDER_PAYMENT_TONE = { on_site: 'gray', awaiting_payment: 'amber', paid: 'green' } as const;
export const ORDER_PAYMENT_METHOD_LABEL: Record<string, string> = { pix: 'Pix', card: 'Cartão' };
export const ROLE_LABEL: Record<Role, string> = { owner: 'Dono', manager: 'Gerente', front_desk: 'Recepção' };


export const AUDIT_ACTION_LABEL: Record<string, string> = {
  'staff.login': 'Entrou no painel',
  'staff.login_failed': 'Tentativa de entrada recusada',
  'staff.locked': 'Conta bloqueada por tentativas',
  'data_deletion.requested': 'Pediu a exclusão dos dados (hóspede)',
  'data_deletion.completed': 'Atendeu um pedido de exclusão de dados',
  'data_deletion.declined': 'Recusou um pedido de exclusão de dados',
  'guest.login_failed': 'Tentativa de entrada falhou (hóspede)',
  'guest.locked': 'Acesso do hóspede bloqueado temporariamente',
  'staff.lockout': 'Acesso da equipe bloqueado temporariamente',
  'staff.created': 'Criou um usuário',
  'staff.updated': 'Alterou um usuário',
  'staff.deactivated': 'Desativou um usuário',
  'staff.password_reset': 'Redefiniu a senha de um usuário',
  'conversation.taken_over': 'Assumiu uma conversa',
  'conversation.released': 'Devolveu uma conversa ao robô',
  'bot.reply_failed': 'O robô não conseguiu responder uma conversa (chamar a equipe)',
  'reservation.created': 'Registrou uma reserva',
  'reservation.updated': 'Editou uma reserva',
  'reservation.status_changed': 'Mudou o status de uma reserva',
  'reservation.companions_changed': 'Alterou os acompanhantes',
  'reservation.welcome_changed': 'Alterou a surpresa de boas-vindas',
  'reservation.rescheduled_by_guest': 'O hóspede trocou a data da reserva',
  'reservation.payment_reversed': 'Pagamento estornado ou contestado',
  'reservation.security_deposit_accepted': 'O hóspede aceitou o termo de caução',
  'reservation.dispute_evidence_opened': 'Abriu o dossiê de contestação',
  'reservation.checked_in': 'Registrou a entrada do hóspede',
  'reservation.checked_out': 'Registrou a saída do hóspede',
  'visit_request.created': 'Pedido de visita ao espaço de eventos',
  'visit_request.status_changed': 'Pedido de visita respondido',
  'order.status_changed': 'Mudou o status de um pedido',
  'order.prepared': 'Confirmou o preparo de um pedido',
  'package.price_changed': 'Mudou o preço de um pacote',
  'menu_item.price_changed': 'Mudou o preço de um prato',
  'bot.settings_changed': 'Alterou o robô (textos, menu ou dúvidas)',
  'site.settings_changed': 'Alterou redes, Pixel, Google ou aviso do site',
  'campaign.changed': 'Alterou a campanha de cupom',
  'business_hours.changed': 'Alterou o horário de atendimento',
  'company.profile_changed': 'Alterou os dados da empresa',
  'company.theme_changed': 'Alterou as cores e fontes',
  'company.reservation_rules_changed': 'Alterou as regras de reserva',
  'company.certificate_uploaded': 'Enviou o certificado digital',
  'company.certificate_removed': 'Removeu o certificado digital',
  'list.exported': 'Exportou uma listagem',
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABEL[action] ?? action.replace(/[._]/g, ' ');
}
