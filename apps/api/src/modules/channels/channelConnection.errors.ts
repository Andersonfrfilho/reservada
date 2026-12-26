// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export class ChannelConnectionInvalidError extends DomainError {
  constructor(message: string, details?: unknown) {
    super({ code: ERROR_CODES.CHANNEL_CONNECTION_INVALID, message, status: 422, details });
  }
}

export class ChannelConnectionNotFoundError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.NOT_FOUND, message: 'Propriedade da Beds24 não encontrada', status: 404 });
  }
}

export class ChannelConnectionNotConfiguredError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.CHANNEL_CONNECTION_NOT_CONFIGURED, message: 'Conecte a conta da Beds24 antes de usar este recurso', status: 409 });
  }
}
