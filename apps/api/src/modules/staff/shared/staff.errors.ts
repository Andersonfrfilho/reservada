// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export class InvalidCredentialsError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_CREDENTIALS, message: 'E-mail ou senha incorretos', status: 401 });
  }
}

export class AccountLockedError extends DomainError {
  constructor(readonly minutesRemaining: number) {
    super({
      code: ERROR_CODES.ACCOUNT_LOCKED,
      message: `Acesso bloqueado por segurança. Tente de novo em ${minutesRemaining} min.`,
      status: 423,
      details: { minutesRemaining },
    });
  }
}

export class AccountInactiveError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.ACCOUNT_INACTIVE, message: 'Este acesso foi desativado', status: 403 });
  }
}

export class EmailAlreadyUsedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.EMAIL_ALREADY_USED, message: 'Já existe um cadastro com este e-mail', status: 409 });
  }
}

export class LastOwnerError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.LAST_OWNER, message: 'O sítio precisa de pelo menos um dono ativo', status: 409 });
  }
}
