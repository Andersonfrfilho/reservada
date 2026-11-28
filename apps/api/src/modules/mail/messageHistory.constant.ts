// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const DELIVERY_STATUS = { QUEUED: 'queued', SENT: 'sent', DELIVERED: 'delivered', FAILED: 'failed', SKIPPED: 'skipped' } as const;
export const DELIVERY_STATUSES = [DELIVERY_STATUS.QUEUED, DELIVERY_STATUS.SENT, DELIVERY_STATUS.DELIVERED, DELIVERY_STATUS.FAILED, DELIVERY_STATUS.SKIPPED] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const DELIVERY_CHANNELS = ['email', 'whatsapp'] as const;

export const DELIVERY_STATUS_LABEL: Readonly<Record<DeliveryStatus, string>> = {
  queued: 'Na fila', sent: 'Enviado', delivered: 'Entregue', failed: 'Falhou', skipped: 'Não enviado',
};
export const RETRY_LABEL = 'Aguardando nova tentativa';
export const TEST_CAPTURE_LABEL = 'Capturado (teste)';
export const RESEND_ATTEMPT_LIMIT = 50;
export const RESENT_FROM_FIELD = 'resentFrom';

// What the team reads instead of a provider code.
export const DELIVERY_REASON_LABEL: Readonly<Record<string, string>> = {
  recipient_unresolved: 'Sem e-mail ou telefone cadastrado',
  suppressed: 'Endereço bloqueado por devolução anterior',
  template_not_found: 'Modelo da mensagem não encontrado',
  throttled: 'Muitas mensagens para a mesma pessoa',
  channel_not_configured: 'Canal de envio não configurado',
  provider_unavailable: 'Serviço de envio fora do ar; nova tentativa automática',
  smtp_unknown: 'O servidor de e-mail não respondeu',
  smtp_rejected: 'O servidor de e-mail recusou a mensagem',
  device_unavailable: 'Aparelho não disponível',
  whatsapp_template_required: 'Fora da janela de 24 h: falta modelo aprovado',
};
