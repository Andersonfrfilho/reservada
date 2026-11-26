// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ERROR_CODES } from '@/shared/errors/codes';
import { DomainError } from '@/shared/errors/AppError';

export class GuestCredentialsError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_CREDENTIALS, message: 'Telefone ou CPF não conferem', status: 401 });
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
