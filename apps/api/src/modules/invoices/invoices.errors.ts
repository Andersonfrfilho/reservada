// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export class InvoiceNotReissuableError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVOICE_NOT_REISSUABLE, message: 'Esta nota não pode ser emitida de novo agora: ela já foi autorizada, cancelada ou está a caminho.', status: 409 });
  }
}

// The company's fiscal setup does not allow issuing right now (off, incomplete, no certificate, production not confirmed); the message says which.
export class InvoiceIssuanceBlockedError extends DomainError {
  constructor(message: string) {
    super({ code: ERROR_CODES.INVOICE_ISSUANCE_BLOCKED, message, status: 409 });
  }
}

export class InvoiceNotCancellableError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVOICE_NOT_CANCELLABLE, message: 'Só uma nota autorizada pode ser cancelada.', status: 409 });
  }
}

export class InvoiceIssuerUnavailableError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVOICE_ISSUER_UNAVAILABLE, message: 'O Sistema Nacional da NFS-e não respondeu. Tente de novo em alguns minutos.', status: 502 });
  }
}
