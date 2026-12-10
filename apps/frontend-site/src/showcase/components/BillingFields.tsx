// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';

import { publicApi } from '../../api/publicApi';
import { t } from '../../i18n/messages';
import { maskCpf } from '../../lib/cpf';
import { digitsOf, maskDocument, maskPostalCode, type BillingDraft, type BillingField, type BillingProblems } from './billingDraft';

type BillingFieldsProps = {
  readonly idPrefix: string;
  readonly draft: BillingDraft;
  readonly setDraft: Dispatch<SetStateAction<BillingDraft>>;
  readonly errors: BillingProblems;
  readonly setErrors: Dispatch<SetStateAction<BillingProblems>>;
  readonly disabled: boolean;
  readonly hasCpf: boolean;
  // The boleto payer may be a company: the field takes a CPF or a CNPJ.
  readonly allowsCnpj?: boolean;
};

// CPF (optional line) and billing address; a full CEP fills state, street, district and city once (the lines stay editable and a failed lookup just leaves them to be typed).
export function BillingFields({ idPrefix, draft, setDraft, errors, setErrors, disabled, hasCpf, allowsCnpj = false }: BillingFieldsProps): ReactNode {
  const [lookup, setLookup] = useState<'idle' | 'loading' | 'not-found'>('idle');
  const idOf = (name: BillingField): string => `${idPrefix}-${name}`;

  function change(name: BillingField, value: string): void {
    setDraft((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  const postalDigits = digitsOf(draft.postalCode);
  useEffect(() => {
    if (postalDigits.length !== 8) return undefined;
    let isActive = true;
    setLookup('loading');
    void publicApi.lookupPostalCode(postalDigits).then((result) => {
      if (!isActive) return;
      if (result.status !== 'found') { setLookup(result.status === 'not-found' ? 'not-found' : 'idle'); return; }
      setLookup('idle');
      // Only the empty lines are filled: what the guest already typed stays.
      setDraft((current) => ({
        ...current,
        street: current.street.trim() === '' ? result.street : current.street,
        district: current.district.trim() === '' ? result.district : current.district,
        city: current.city.trim() === '' ? result.city : current.city,
        state: current.state.trim() === '' ? result.state : current.state,
      }));
      setErrors(({ street: _street, city: _city, state: _state, ...rest }) => rest);
    }).catch(() => { if (isActive) setLookup('idle'); });
    return () => { isActive = false; };
  }, [postalDigits, setDraft, setErrors]);

  const field = (name: BillingField, props: { readonly label: string; readonly wide?: boolean; readonly inputMode?: 'numeric' | 'text'; readonly autoComplete?: string; readonly placeholder?: string; readonly mask?: (value: string) => string; readonly maxLength?: number }): ReactNode => (
    <div className={props.wide ? 'form-field boleto-wide' : 'form-field'}>
      <label htmlFor={idOf(name)}>{props.label}</label>
      <input id={idOf(name)} inputMode={props.inputMode ?? 'text'} autoComplete={props.autoComplete ?? 'off'} placeholder={props.placeholder} maxLength={props.maxLength} value={draft[name]}
        aria-invalid={errors[name] !== undefined} aria-describedby={`${idOf(name)}-error`} disabled={disabled}
        onChange={(event) => change(name, props.mask ? props.mask(event.target.value) : event.target.value)} />
      <span className="field-error" id={`${idOf(name)}-error`} role="alert">{errors[name] ?? ''}</span>
    </div>
  );

  return (
    <>
      <div className="boleto-fields">
        {hasCpf && field('cpf', { label: allowsCnpj ? 'CPF ou CNPJ' : 'CPF', wide: true, inputMode: 'numeric', placeholder: allowsCnpj ? '000.000.000-00 / 00.000.000/0000-00' : '000.000.000-00', mask: allowsCnpj ? maskDocument : maskCpf })}
        {field('postalCode', { label: t('payment.boleto.postalCode'), inputMode: 'numeric', autoComplete: 'postal-code', placeholder: '00000-000', mask: maskPostalCode })}
        {field('state', { label: t('payment.boleto.state'), autoComplete: 'address-level1', placeholder: 'UF', maxLength: 2, mask: (value) => value.toUpperCase() })}
        {field('street', { label: t('payment.boleto.street'), wide: true, autoComplete: 'address-line1', maxLength: 120 })}
        {field('number', { label: t('payment.boleto.number'), maxLength: 10 })}
        {field('complement', { label: t('payment.boleto.complement'), autoComplete: 'address-line2', maxLength: 60 })}
        {field('district', { label: t('payment.boleto.district'), maxLength: 60 })}
        {field('city', { label: t('payment.boleto.city'), autoComplete: 'address-level2', maxLength: 80 })}
      </div>
      {lookup === 'loading' && <p className="portal-note" role="status">{t('payment.boleto.lookingUp')}</p>}
      {lookup === 'not-found' && <p className="field-error" role="status">{t('payment.boleto.postalCodeNotFound')}</p>}
    </>
  );
}
