// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export class EvolutionNotConfiguredError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.EVOLUTION_NOT_CONFIGURED, message: 'O servidor do WhatsApp de pós-venda não está configurado neste ambiente', status: 409 });
  }
}

export class EvolutionUnavailableError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.EVOLUTION_UNAVAILABLE, message: 'O servidor do WhatsApp de pós-venda não respondeu. Tente de novo em instantes', status: 503 });
  }
}

export class EvolutionLineNotConnectedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.EVOLUTION_LINE_NOT_CONNECTED, message: 'Conecte o celular da linha antes de trocar o nome ou a foto', status: 409 });
  }
}
