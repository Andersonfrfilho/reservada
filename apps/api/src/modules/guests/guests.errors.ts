// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ERROR_CODES } from '@/shared/errors/codes';
import { DomainError } from '@/shared/errors/AppError';

export class GuestCredentialsError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_CREDENTIALS, message: 'E-mail, telefone ou senha não conferem', status: 401 });
  }
}

const IDENTITY_CONFLICT_MESSAGE = 'Este telefone já tem cadastro. Entre na Área do hóspede com telefone e CPF.';

export class GuestIdentityConflictError extends DomainError {
  constructor() {
    super({
      code: ERROR_CODES.INVALID_CREDENTIALS, status: 409, details: [{ path: 'guestPhone', message: IDENTITY_CONFLICT_MESSAGE }],
      message: IDENTITY_CONFLICT_MESSAGE,
    });
  }
}

export class GuestPasswordSetupRequiredError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.GUEST_PASSWORD_SETUP_REQUIRED, message: 'Crie sua senha para continuar. Vamos confirmar seu CPF uma única vez.', status: 401 });
  }
}

const EMAIL_USED_MESSAGE = 'Este e-mail já tem cadastro. Entre com a sua senha ou use "Esqueci minha senha".';

export class GuestEmailAlreadyUsedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.GUEST_EMAIL_ALREADY_USED, status: 409, message: EMAIL_USED_MESSAGE, details: [{ path: 'email', message: EMAIL_USED_MESSAGE }] });
  }
}

export class WeakPasswordError extends DomainError {
  constructor(message: string) {
    super({ code: ERROR_CODES.WEAK_PASSWORD, status: 400, message, details: [{ path: 'password', message }] });
  }
}

export class InvalidOrExpiredLinkError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_OR_EXPIRED_LINK, message: 'Este link não vale mais. Peça um novo.', status: 400 });
  }
}
