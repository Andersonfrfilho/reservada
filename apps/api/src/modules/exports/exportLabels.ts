// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The wording of the panel (apps/frontend-panel/src/lib/labels.ts), so a sheet reads like the screen it came from.
export const EXPORT_LABEL = {
  reservationStatus: { pending: 'Pré-reserva', awaiting_payment: 'Pré-reserva (aguardando pagamento)', payment_confirming: 'Em confirmação', confirmed: 'Confirmada', expired: 'Expirada', refused: 'Recusada', cancelled: 'Cancelada' },
  reservationChannel: { whatsapp: 'WhatsApp', site: 'Site', panel: 'Painel', ota: 'Portal' },
  reservationKind: { lodging: 'Hospedagem', event: 'Evento', restaurant: 'Mesa' },
  orderStatus: { pending: 'Aguardando', confirmed: 'Confirmado', cancelled: 'Cancelado', delivered: 'Entregue' },
  orderChannel: { whatsapp: 'WhatsApp', site: 'Site' },
  role: { owner: 'Dono', manager: 'Gerente', front_desk: 'Recepção' },
  staffStatus: { active: 'Ativo', inactive: 'Inativo' },
  documentSource: { customer: 'Cliente', agent: 'Equipe', bot: 'Robô' },
} as const satisfies Record<string, Readonly<Record<string, string>>>;

const AUDIT_ACTION_LABEL: Readonly<Record<string, string>> = {
  'staff.login': 'Entrou no painel',
  'staff.login_failed': 'Tentativa de entrada recusada',
  'staff.locked': 'Conta bloqueada por tentativas',
  'staff.created': 'Criou um usuário',
  'staff.updated': 'Alterou um usuário',
  'staff.deactivated': 'Desativou um usuário',
  'staff.password_reset': 'Redefiniu a senha de um usuário',
  'staff.password_changed': 'Trocou a própria senha',
  'staff.email_changed': 'Trocou o próprio e-mail',
  'staff.phone_changed': 'Trocou o próprio telefone',
  'staff.recovered': 'Recuperou o acesso de um usuário',
  'conversation.taken_over': 'Assumiu uma conversa',
  'conversation.released': 'Devolveu uma conversa ao robô',
  'bot.reply_failed': 'O robô não conseguiu responder uma conversa (chamar a equipe)',
  'reservation.created': 'Registrou uma reserva',
  'reservation.updated': 'Editou uma reserva',
  'reservation.status_changed': 'Mudou o status de uma reserva',
  'reservation.rescheduled_by_guest': 'O hóspede trocou a data da reserva',
  'order.status_changed': 'Mudou o status de um pedido',
  'package.price_changed': 'Mudou o preço de um pacote',
  'menu_item.price_changed': 'Mudou o preço de um prato',
  'bot.settings_changed': 'Alterou o robô (textos, menu ou dúvidas)',
  'site.settings_changed': 'Alterou redes, Pixel, Google ou aviso do site',
  'campaign.changed': 'Alterou a campanha de cupom',
  'business_hours.changed': 'Alterou o horário de atendimento',
  'company.profile_changed': 'Alterou os dados da empresa',
  'company.theme_changed': 'Alterou as cores e fontes',
  'company.reservation_rules_changed': 'Alterou as regras de reserva',
  'company.review_link_changed': 'Alterou o link de avaliação',
  'reservation.companions_changed': 'Alterou os acompanhantes de uma reserva',
  'reservation.welcome_changed': 'Alterou a surpresa de boas-vindas de uma reserva',
  'company.certificate_uploaded': 'Enviou o certificado digital',
  'company.certificate_removed': 'Removeu o certificado digital',
  'list.exported': 'Exportou uma listagem',
  'message.resent': 'Reenviou uma mensagem',
  'guest_account.password_changed': 'Hóspede trocou a senha',
  'guest_account.email_changed': 'Hóspede trocou o e-mail',
  'guest_account.phone_changed': 'Hóspede trocou o telefone',
  'guest_account.phone_verified': 'Telefone do hóspede verificado',
  'guest_account.phone_verification_declined': 'Alguém negou a ativação do celular de uma conta',
  'guest_account.recovered': 'Recuperou a conta de um hóspede',
  'company.guest_activation_changed': 'Alterou a exigência de e-mail e celular confirmados',
  'company.phone_verification_changed': 'Alterou o método de verificação do telefone',
};

export function labelOf(labels: Readonly<Record<string, string>>, key: string): string {
  return labels[key] ?? key;
}

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABEL[action] ?? action.replace(/[._]/g, ' ');
}
