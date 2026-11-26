// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { focusNextField } from '@/lib/focusNext';
import { maskPhone } from '@/lib/phoneMask';
import { maskPostalCode, normalizePostalCode } from '@/lib/postalCode';
import { Field } from '@/ui/Field';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';

import type { CompanyProfileForm } from './useCompanyProfileForm';

const STATES = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
const STATE_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Escolha o estado' }, ...STATES.map((state) => ({ id: state, label: state }))];

export function ContactSection({ form }: { readonly form: CompanyProfileForm }): ReactNode {
  const { draft, errors } = form;
  const { address } = draft;
  return (
    <>
      <section className="card company-card" aria-labelledby="company-contact">
        <h2 id="company-contact">Contato</h2>
        <div className="form-grid">
          <Field label="E-mail" error={errors.email}>
            {(props) => <input {...props} type="email" maxLength={160} autoComplete="email" value={draft.email} onBlur={() => form.validateField('email')} onChange={(event) => form.setField('email', event.target.value)} />}
          </Field>
          <Field label="Telefone" error={errors.phone}>
            {(props) => <input {...props} type="tel" inputMode="tel" placeholder="(00) 00000-0000" maxLength={15} value={maskPhone(draft.phone)} onBlur={() => form.validateField('phone')} onChange={(event) => form.setField('phone', maskPhone(event.target.value))} />}
          </Field>
        </div>
      </section>
      <section className="card company-card" aria-labelledby="company-address">
        <h2 id="company-address">Endereço</h2>
        <div className="form-grid">
          <Field label="CEP" error={errors.postalCode}>
            {(props) => (
              <input {...props} inputMode="numeric" placeholder="00000-000" maxLength={9} autoComplete="postal-code" value={maskPostalCode(address.postalCode)} onBlur={() => form.validateField('postalCode')}
                onChange={(event) => {
                  form.setAddressField('postalCode', maskPostalCode(event.target.value));
                  if (normalizePostalCode(event.target.value).length === 8) focusNextField(event.target);
                }} />
            )}
          </Field>
          <Field label="Rua">{(props) => <input {...props} maxLength={160} autoComplete="address-line1" value={address.street} onChange={(event) => form.setAddressField('street', event.target.value)} />}</Field>
          <Field label="Número">{(props) => <input {...props} maxLength={20} value={address.streetNumber} onChange={(event) => form.setAddressField('streetNumber', event.target.value)} />}</Field>
          <Field label="Complemento">{(props) => <input {...props} maxLength={80} value={address.complement} onChange={(event) => form.setAddressField('complement', event.target.value)} />}</Field>
          <Field label="Bairro">{(props) => <input {...props} maxLength={80} value={address.district} onChange={(event) => form.setAddressField('district', event.target.value)} />}</Field>
          <Field label="Cidade">{(props) => <input {...props} maxLength={80} autoComplete="address-level2" value={address.city} onChange={(event) => form.setAddressField('city', event.target.value)} />}</Field>
          <div className="field">
            <span className="field-label" id="company-state-label">Estado</span>
            <SelectMenu id="company-state" label="Estado" options={STATE_OPTIONS} value={address.state} onChange={(next) => form.setAddressField('state', next)} />
          </div>
        </div>
      </section>
    </>
  );
}
