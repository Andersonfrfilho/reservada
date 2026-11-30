// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export class ConversationNotInHumanModeError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.CONVERSATION_NOT_IN_HUMAN_MODE, message: 'Assuma a conversa antes de responder', status: 409 });
  }
}

export class WhatsAppWindowClosedError extends DomainError {
  constructor() {
    super({
      code: ERROR_CODES.WHATSAPP_WINDOW_CLOSED,
      message: 'Já passaram 24 h da última mensagem do cliente. Pela regra da Meta, só dá para escrever com um modelo aprovado.',
      status: 409,
    });
  }
}

export class WhatsAppSendFailedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.WHATSAPP_SEND_FAILED, message: 'O WhatsApp não aceitou a mensagem agora. Tente de novo em instantes.', status: 502 });
  }
}

export class InvalidWebhookSignatureError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_WEBHOOK_SIGNATURE, message: 'Assinatura inválida', status: 401 });
  }
}

export class SimulatorDisabledError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.SIMULATOR_DISABLED, message: 'O simulador está desligado neste ambiente', status: 404 });
  }
}

export class FlowVersionConflictError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.FLOW_VERSION_CONFLICT, message: 'Outra pessoa salvou este fluxo antes. Recarregue para ver a versão nova.', status: 409 });
  }
}

export class InvalidFlowGraphPayloadError extends DomainError {
  constructor(message: string) {
    super({ code: ERROR_CODES.INVALID_FLOW_GRAPH, message, status: 422 });
  }
}

export class OutboundMessageNotFailedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.OUTBOUND_MESSAGE_NOT_FAILED, message: 'Só dá para reenviar uma mensagem que não foi enviada', status: 409 });
  }
}

export class IdempotencyKeyReusedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.IDEMPOTENCY_KEY_REUSED, message: 'Esta chave de envio já foi usada em outra conversa', status: 409 });
  }
}
