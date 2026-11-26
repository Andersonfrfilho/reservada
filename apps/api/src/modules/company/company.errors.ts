// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ERROR_CODES } from '@/shared/errors/codes';
import { DomainError } from '@/shared/errors/AppError';

export class CertificateInvalidError extends DomainError {
  constructor(message = 'Arquivo de certificado inválido: envie um certificado A1 (.pfx ou .p12) com a chave privada') {
    super({ code: ERROR_CODES.CERTIFICATE_INVALID, message, status: 422 });
  }
}

export class CertificatePasswordInvalidError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.CERTIFICATE_PASSWORD_INVALID, message: 'Senha do certificado incorreta', status: 422 });
  }
}

export class CertificateExpiredError extends DomainError {
  constructor(params: { readonly validTo: Date }) {
    super({ code: ERROR_CODES.CERTIFICATE_EXPIRED, message: 'Este certificado já venceu ou ainda não começou a valer', status: 422, details: { validTo: params.validTo.toISOString() } });
  }
}

export class CompanyTaxIdInvalidError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.COMPANY_TAX_ID_INVALID, message: 'CNPJ inválido', status: 400, details: [{ path: 'taxId', message: 'CNPJ inválido' }] });
  }
}
