// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { CNPJ_LENGTH, maskCnpj, normalizeCnpj } from '@/lib/cnpj';
import { focusNextField } from '@/lib/focusNext';
import { Field } from '@/ui/Field';

import type { CompanyProfileForm } from './useCompanyProfileForm';

export function IdentificationSection({ form }: { readonly form: CompanyProfileForm }): ReactNode {
  const { draft, errors } = form;
  return (
    <section className="card company-card" aria-labelledby="company-identification">
      <h2 id="company-identification">Identificação</h2>
      <div className="form-grid">
        <Field label="Nome fantasia" hint="Aparece no site, no painel e nas mensagens." error={errors.tradeName}>
          {(props) => <input {...props} maxLength={160} autoComplete="organization" value={draft.tradeName} onBlur={() => form.validateField('tradeName')} onChange={(event) => form.setField('tradeName', event.target.value)} />}
        </Field>
        <Field label="Razão social" hint="Como está no cartão do CNPJ.">
          {(props) => <input {...props} maxLength={160} value={draft.legalName} onChange={(event) => form.setField('legalName', event.target.value)} />}
        </Field>
        <Field label="CNPJ" error={errors.taxId}>
          {(props) => (
            <input {...props} inputMode="numeric" placeholder="00.000.000/0000-00" maxLength={18} value={maskCnpj(draft.taxId)} onBlur={() => form.validateField('taxId')}
              onChange={(event) => {
                form.setField('taxId', maskCnpj(event.target.value));
                if (normalizeCnpj(event.target.value).length === CNPJ_LENGTH) focusNextField(event.target);
              }} />
          )}
        </Field>
        <Field label="Inscrição municipal" hint="Opcional. Necessária para nota de serviço (NFS-e).">
          {(props) => <input {...props} maxLength={30} value={draft.municipalRegistration} onChange={(event) => form.setField('municipalRegistration', event.target.value)} />}
        </Field>
        <Field label="Inscrição estadual" hint="Opcional.">
          {(props) => <input {...props} maxLength={30} value={draft.stateRegistration} onChange={(event) => form.setField('stateRegistration', event.target.value)} />}
        </Field>
      </div>
    </section>
  );
}
