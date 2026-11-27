// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { BillingCompany } from '@/api/types';
import { Chip } from '@/ui/Chip';

function describeAddress(address: NonNullable<BillingCompany['address']>): string {
  const street = [address.street, address.streetNumber].filter(Boolean).join(', ');
  const city = [address.city, address.state].filter(Boolean).join(' - ');
  return [street, address.complement, address.district, city, address.postalCode].filter(Boolean).join(' · ');
}

export function CompanyBlock({ company }: { readonly company: BillingCompany }): ReactNode {
  const address = company.address ? describeAddress(company.address) : '';
  return (
    <section className="detail-section company-block" aria-label="Reserva em nome da empresa">
      <div className="section-head">
        <h3>Reserva em nome da empresa</h3>
        <Chip tone={company.isCnpjVerified ? 'green' : 'amber'}>{company.isCnpjVerified ? 'CNPJ verificado' : 'CNPJ não verificado'}</Chip>
      </div>
      <p className="company-trade-name">{company.tradeName}</p>
      <dl className="detail-grid">
        <div><dt>Razão social</dt><dd>{company.legalName}</dd></div>
        <div><dt>CNPJ</dt><dd>{company.cnpjFormatted}</dd></div>
        {company.cnpjStatus ? <div><dt>Situação na Receita</dt><dd>{company.cnpjStatus}</dd></div> : null}
        {address ? <div className="is-wide"><dt>Endereço</dt><dd>{address}</dd></div> : null}
      </dl>
    </section>
  );
}
