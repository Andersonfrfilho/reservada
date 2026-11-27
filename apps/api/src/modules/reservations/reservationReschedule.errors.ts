// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ERROR_CODES } from '@/shared/errors/codes';
import { DomainError } from '@/shared/errors/AppError';

export class RescheduleNotAllowedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.RESCHEDULE_NOT_ALLOWED, status: 409, message: 'Esta reserva não pode ter a data trocada por aqui. Fale com a equipe.' });
  }
}

export class RescheduleTooLateError extends DomainError {
  constructor(params: { readonly minimumDays: number }) {
    const unit = params.minimumDays === 1 ? 'dia' : 'dias';
    super({ code: ERROR_CODES.RESCHEDULE_TOO_LATE, status: 409, message: `A data só pode ser trocada até ${params.minimumDays} ${unit} antes da entrada. Fale com a equipe.` });
  }
}

export class RescheduleLimitReachedError extends DomainError {
  constructor(params: { readonly maximumChanges: number }) {
    const unit = params.maximumChanges === 1 ? 'troca' : 'trocas';
    super({ code: ERROR_CODES.RESCHEDULE_LIMIT_REACHED, status: 409, message: `Esta reserva já usou as ${params.maximumChanges} ${unit} permitidas. Fale com a equipe.` });
  }
}
