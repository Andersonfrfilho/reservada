// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export class PaymentConnectionInvalidError extends DomainError {
  constructor(message: string, details?: unknown) {
    super({ code: ERROR_CODES.PAYMENT_CONNECTION_INVALID, message, status: 422, details });
  }
}

export class PaymentConnectionNotConfiguredError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.PAYMENT_CONNECTION_NOT_CONFIGURED, message: 'Conecte a conta da Stripe antes de usar este recurso', status: 409 });
  }
}

export class PaymentWebhookTokenInvalidError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_WEBHOOK_SIGNATURE, message: 'Token do aviso inválido', status: 401 });
  }
}

// The provider could not be asked about the notice (it answers 503 so the provider sends it again).
export class PaymentWebhookUnavailableError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.PAYMENT_WEBHOOK_UNAVAILABLE, message: 'Não foi possível receber o aviso agora', status: 503 });
  }
}
