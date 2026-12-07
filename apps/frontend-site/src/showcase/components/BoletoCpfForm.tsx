// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi, type BoletoAddress } from '../../api/publicApi';
import type { GuestPayment } from '../../api/types';
import { t } from '../../i18n/messages';
import { isValidCpf, maskCpf } from '../../lib/cpf';
import { Icon } from './Icon';

type BoletoCpfFormProps = { readonly code: string; readonly onIssued: (payment: GuestPayment) => void };
type Field = 'cpf' | keyof BoletoAddress;
type Draft = Record<Field, string>;

const EMPTY: Draft = { cpf: '', postalCode: '', street: '', number: '', complement: '', district: '', city: '', state: '' };
const REQUIRED: readonly Field[] = ['postalCode', 'street', 'number', 'city', 'state'];
const UF_PATTERN = /^[A-Z]{2}$/;

const digitsOf = (value: string): string => value.replace(/\D/g, '');
const maskPostalCode = (value: string): string => {
  const digits = digitsOf(value).slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};

// Problems found before sending (the server checks again): the CPF, a full CEP, the state's two letters and the required lines.
function problemsOf(draft: Draft): Partial<Record<Field, string>> {
  const problems: Partial<Record<Field, string>> = {};
  if (!isValidCpf(draft.cpf)) problems.cpf = t('common.validation.cpf');
  for (const field of REQUIRED) if (draft[field].trim() === '') problems[field] = t('payment.boleto.required');
  if (problems.postalCode === undefined && digitsOf(draft.postalCode).length !== 8) problems.postalCode = t('payment.boleto.invalidPostalCode');
  if (problems.state === undefined && !UF_PATTERN.test(draft.state.trim().toUpperCase())) problems.state = t('payment.boleto.invalidState');
  return problems;
}

// The boleto needs the payer's CPF and address, which the site never keeps: the guest types them here and the boleto is made right away.
export function BoletoCpfForm({ code, onIssued }: BoletoCpfFormProps): ReactNode {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [isSending, setIsSending] = useState(false);
  const idOf = (field: Field): string => `boleto-${field}-${code}`;

  function change(field: Field, value: string): void {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const problems = problemsOf(draft);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setIsSending(true);
    setFailure(undefined);
    const optional = (key: 'complement' | 'district', value: string): Partial<BoletoAddress> => (value.trim() === '' ? {} : { [key]: value.trim() });
    try {
      onIssued(await publicApi.issueReservationBoleto(code, {
        cpf: digitsOf(draft.cpf),
        address: {
          postalCode: digitsOf(draft.postalCode), street: draft.street.trim(), number: draft.number.trim(), city: draft.city.trim(), state: draft.state.trim().toUpperCase(),
          ...optional('complement', draft.complement), ...optional('district', draft.district),
        },
      }));
    } catch (error: unknown) {
      setFailure(describeError(error));
    } finally {
      setIsSending(false);
    }
  }

  const field = (name: Field, props: { readonly label: string; readonly wide?: boolean; readonly inputMode?: 'numeric' | 'text'; readonly autoComplete?: string; readonly placeholder?: string; readonly mask?: (value: string) => string; readonly maxLength?: number }): ReactNode => (
    <div className={props.wide ? 'form-field boleto-wide' : 'form-field'}>
      <label htmlFor={idOf(name)}>{props.label}</label>
      <input id={idOf(name)} inputMode={props.inputMode ?? 'text'} autoComplete={props.autoComplete ?? 'off'} placeholder={props.placeholder} maxLength={props.maxLength} value={draft[name]}
        aria-invalid={errors[name] !== undefined} aria-describedby={`${idOf(name)}-error`} disabled={isSending}
        onChange={(event) => change(name, props.mask ? props.mask(event.target.value) : event.target.value)} />
      <span className="field-error" id={`${idOf(name)}-error`} role="alert">{errors[name] ?? ''}</span>
    </div>
  );

  return (
    <form className="boleto-cpf-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
      <p className="portal-note"><Icon name="barcode" /><span>{t('payment.boleto.askPayer')}</span></p>
      <div className="boleto-fields">
        {field('cpf', { label: 'CPF', wide: true, inputMode: 'numeric', placeholder: '000.000.000-00', mask: maskCpf })}
        {field('postalCode', { label: t('payment.boleto.postalCode'), inputMode: 'numeric', autoComplete: 'postal-code', placeholder: '00000-000', mask: maskPostalCode })}
        {field('state', { label: t('payment.boleto.state'), autoComplete: 'address-level1', placeholder: 'UF', maxLength: 2, mask: (value) => value.toUpperCase() })}
        {field('street', { label: t('payment.boleto.street'), wide: true, autoComplete: 'address-line1', maxLength: 120 })}
        {field('number', { label: t('payment.boleto.number'), maxLength: 10 })}
        {field('complement', { label: t('payment.boleto.complement'), autoComplete: 'address-line2', maxLength: 60 })}
        {field('district', { label: t('payment.boleto.district'), maxLength: 60 })}
        {field('city', { label: t('payment.boleto.city'), autoComplete: 'address-level2', maxLength: 80 })}
      </div>
      {failure === undefined ? null : <p className="card-pay-error" role="alert">{failure}</p>}
      <button type="submit" className="btn btn-primary" aria-busy={isSending} disabled={isSending}>
        <Icon name="barcode" /><span>{t(isSending ? 'reservation.common.sending' : 'payment.boleto.issue')}</span>
      </button>
    </form>
  );
}
