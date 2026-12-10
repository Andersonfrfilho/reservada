// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BoletoAddress } from '../../api/publicApi';
import { t } from '../../i18n/messages';
import { isValidCnpj, maskCnpj } from '../../lib/cnpj';
import { isValidCpf, maskCpf } from '../../lib/cpf';

// The payer's CPF and billing address as typed (the boleto form and "Minha conta > Endereço e CPF de cobrança" share it).
export type BillingField = 'cpf' | keyof BoletoAddress;
export type BillingDraft = Record<BillingField, string>;
export type BillingProblems = Partial<Record<BillingField, string>>;

export const EMPTY_BILLING_DRAFT: BillingDraft = { cpf: '', postalCode: '', street: '', number: '', complement: '', district: '', city: '', state: '' };
const REQUIRED: readonly BillingField[] = ['postalCode', 'street', 'number', 'city', 'state'];
const UF_PATTERN = /^[A-Z]{2}$/;

// The boleto payer's document: a CPF (up to 11 digits) or a CNPJ (14), masked as it is typed and checked by the check digits.
export const maskDocument = (value: string): string => (value.replace(/\D/g, '').length <= 11 ? maskCpf(value) : maskCnpj(value.replace(/\D/g, '').slice(0, 14)));
export const isValidDocument = (value: string): boolean => isValidCpf(value) || isValidCnpj(value);

export const digitsOf = (value: string): string => value.replace(/\D/g, '');
export const maskPostalCode = (value: string): string => {
  const digits = digitsOf(value).slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};

export function draftFromAddress(address: BoletoAddress | null): BillingDraft {
  return address === null ? EMPTY_BILLING_DRAFT : {
    ...EMPTY_BILLING_DRAFT, postalCode: maskPostalCode(address.postalCode), street: address.street, number: address.number, complement: address.complement ?? '',
    district: address.district ?? '', city: address.city, state: address.state,
  };
}

// Problems found before sending (the server checks again): the CPF (when asked), a full CEP, the state's two letters and the required lines.
export function billingProblemsOf(draft: BillingDraft, options: { readonly isCpfRequired: boolean; readonly allowsCnpj?: boolean }): BillingProblems {
  const problems: BillingProblems = {};
  if (options.isCpfRequired && !(options.allowsCnpj === true ? isValidDocument(draft.cpf) : isValidCpf(draft.cpf))) problems.cpf = t(options.allowsCnpj === true ? 'payment.boleto.invalidDocument' : 'common.validation.cpf');
  for (const field of REQUIRED) if (draft[field].trim() === '') problems[field] = t('payment.boleto.required');
  if (problems.postalCode === undefined && digitsOf(draft.postalCode).length !== 8) problems.postalCode = t('payment.boleto.invalidPostalCode');
  if (problems.state === undefined && !UF_PATTERN.test(draft.state.trim().toUpperCase())) problems.state = t('payment.boleto.invalidState');
  return problems;
}

export function addressOfDraft(draft: BillingDraft): BoletoAddress {
  const optional = (key: 'complement' | 'district', value: string): Partial<BoletoAddress> => (value.trim() === '' ? {} : { [key]: value.trim() });
  return {
    postalCode: digitsOf(draft.postalCode), street: draft.street.trim(), number: draft.number.trim(), city: draft.city.trim(), state: draft.state.trim().toUpperCase(),
    ...optional('complement', draft.complement), ...optional('district', draft.district),
  };
}
