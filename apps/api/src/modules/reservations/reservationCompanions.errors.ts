// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ERROR_CODES } from '@/shared/errors/codes';
import { DomainError } from '@/shared/errors/AppError';

export class CompanionsLimitExceededError extends DomainError {
  constructor(params: { readonly maximum: number; readonly group?: 'adult' | 'child' }) {
    const message = params.group === 'child'
      ? (params.maximum === 0 ? 'Esta reserva não tem crianças: ajuste a quantidade antes de informar uma criança' : `Esta reserva tem ${params.maximum} ${params.maximum === 1 ? 'criança' : 'crianças'}`)
      : params.group === 'adult'
        ? (params.maximum === 0 ? 'Esta reserva tem um adulto só: não há vaga para outro acompanhante adulto' : `Esta reserva comporta até ${params.maximum} acompanhantes adultos (quem reserva conta como um adulto)`)
        : params.maximum === 0 ? 'Esta reserva é para uma pessoa só: não há vaga para acompanhantes' : `Esta reserva comporta até ${params.maximum} acompanhantes (quem reserva conta como uma pessoa)`;
    super({ code: ERROR_CODES.COMPANIONS_LIMIT_EXCEEDED, status: 400, message, details: [{ field: 'companions', message }] });
  }
}

export class CompanionsLockedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.COMPANIONS_LOCKED, status: 409, message: 'Os acompanhantes não podem mais ser alterados por aqui. Fale com a equipe.' });
  }
}
