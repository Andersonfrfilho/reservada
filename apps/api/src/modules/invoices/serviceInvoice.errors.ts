// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export class InvoicesNotConfiguredError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVOICES_NOT_CONFIGURED, message: 'Conecte o Asaas e preencha os dados da nota fiscal antes de emitir', status: 409 });
  }
}

// What the provider (or the city behind it) refused, in its own words, so the owner knows what to fix.
export class InvoiceProviderRefusedError extends DomainError {
  constructor(descriptions: readonly string[]) {
    super({ code: ERROR_CODES.INVOICE_PROVIDER_REFUSED, message: descriptions.join(' · '), status: 422, details: { descriptions } });
  }
}

export class InvoiceNotAllowedError extends DomainError {
  constructor(message: string) {
    super({ code: ERROR_CODES.INVOICE_NOT_ALLOWED, message, status: 409 });
  }
}
