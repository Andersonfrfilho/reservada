// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DomainError, ValidationError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import type { CnpjLookupService } from './cnpjLookup.service';
import type { BillingRequest, ResolvedBilling } from './reservationBilling.types';

export class CompanyCnpjNotActiveError extends DomainError {
  constructor(params: { readonly registrationStatus: string }) {
    const message = `Este CNPJ está com situação ${params.registrationStatus} na Receita Federal. Só empresas ativas podem reservar em nome da empresa.`;
    super({ code: ERROR_CODES.COMPANY_CNPJ_NOT_ACTIVE, status: 422, message, details: [{ path: 'billing.cnpj', message }] });
  }
}

const LEGAL_NAME_REQUIRED_MESSAGE = 'Não conseguimos consultar o CNPJ agora: informe a razão social';

// Turns what the booker typed into what is stored: the lookup is the source when it answers; the booker's text never overrides it.
export class ReservationBillingService {
  constructor(private readonly cnpjLookup: CnpjLookupService) {}

  async lookup(cnpj: string): ReturnType<CnpjLookupService['lookup']> {
    return this.cnpjLookup.lookup(cnpj);
  }

  async resolve(request: BillingRequest): Promise<ResolvedBilling> {
    const result = await this.cnpjLookup.lookup(request.cnpj);
    if (result.status === 'found') {
      const { company } = result;
      if (!company.isActive) throw new CompanyCnpjNotActiveError({ registrationStatus: company.registrationStatus });
      return { cnpj: request.cnpj, legalName: company.legalName, tradeName: company.tradeName, cnpjStatus: company.registrationStatus, isCnpjVerified: true, address: company.address };
    }
    if (!request.legalName) throw new ValidationError(LEGAL_NAME_REQUIRED_MESSAGE, [{ path: 'billing.legalName', message: LEGAL_NAME_REQUIRED_MESSAGE }]);
    return { cnpj: request.cnpj, legalName: request.legalName, tradeName: request.legalName, cnpjStatus: null, isCnpjVerified: false, address: null };
  }
}
