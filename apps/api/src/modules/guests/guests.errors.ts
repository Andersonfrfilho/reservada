// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ERROR_CODES } from '@/shared/errors/codes';
import { DomainError } from '@/shared/errors/AppError';

export class GuestCredentialsError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_CREDENTIALS, message: 'E-mail, telefone ou senha não conferem', status: 401 });
  }
}

// One neutral text for phone, CPF and e-mail collisions, so the reply does not tell them apart; no field path, so the site shows it above the form.
const IDENTITY_CONFLICT_MESSAGE = 'Não foi possível concluir com estes dados. Se você já tem cadastro, entre na Área do hóspede com telefone e CPF; se não, confira o telefone e use outro e-mail.';

export class GuestIdentityConflictError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.GUEST_IDENTITY_CONFLICT, status: 409, message: IDENTITY_CONFLICT_MESSAGE });
  }
}

export class GuestPasswordSetupRequiredError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.GUEST_PASSWORD_SETUP_REQUIRED, message: 'Crie sua senha para continuar. Vamos confirmar seu CPF uma única vez.', status: 401 });
  }
}

// The account already has an e-mail: the password is created only through the link sent to that address, never by phone + CPF alone.
export class GuestPasswordLinkSentError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.GUEST_PASSWORD_LINK_SENT, message: 'Enviamos para o e-mail da sua conta um link para criar a senha. Ele vale por 72 horas.', status: 409 });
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

export class CurrentPasswordInvalidError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.CURRENT_PASSWORD_INVALID, status: 403, message: 'A senha atual não confere', details: [{ path: 'currentPassword', message: 'A senha atual não confere' }] });
  }
}

const PHONE_USED_MESSAGE = 'Este telefone já está em outra conta.';

export class GuestPhoneAlreadyUsedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.GUEST_PHONE_ALREADY_USED, status: 409, message: PHONE_USED_MESSAGE, details: [{ path: 'phone', message: PHONE_USED_MESSAGE }] });
  }
}

export class PhoneInvalidError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.PHONE_INVALID, status: 400, message: 'Informe um celular com DDD, ex.: (11) 99999-0000', details: [{ path: 'phone', message: 'Informe um celular com DDD, ex.: (11) 99999-0000' }] });
  }
}

export class VerificationCodeInvalidError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.VERIFICATION_CODE_INVALID, status: 400, message: 'Este código não vale mais. Peça um novo.' });
  }
}

export class GuestActivationRequiredError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.GUEST_ACTIVATION_REQUIRED, status: 403, message: 'Confirme seu e-mail e seu celular para fazer isso. A etapa está no topo da sua conta.' });
  }
}
