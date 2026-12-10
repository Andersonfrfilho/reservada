// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';
import { BRAZILIAN_DOCUMENT_KIND, detectBrazilianDocumentKind, isValidBrazilianDocument } from './brazilianDocuments';
import { isValidCpf } from './cpf';
import { isCompletePhone } from './phoneMask';
import { todayIso } from './format';

export type ReservationFormValues = {
  readonly kind: 'lodging' | 'event';
  readonly packageId: string;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string;
  readonly guestCpf: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly notes: string;
  readonly acceptsPrivacy: boolean;
  readonly isCompany: boolean;
  readonly cnpj: string;
  readonly legalName: string;
  // Occupancy profile of a package priced by profile (spec 006); empty when the package has none.
  readonly priceOptionKey: string;
  // A pet comes along: only read by a package whose profiles follow the party.
  readonly hasPet: boolean;
  // Coupon of the open campaign; empty when none.
  readonly couponCode: string;
  // Version of the security deposit term the guest ticked (stay inside the cancellation deadline); empty = not accepted. Never kept in the draft.
  readonly securityDepositTermVersion: string;
  // The guest pays the whole total now instead of the deposit (only offered with a paid hold).
  readonly payInFull: boolean;
  // How the guest pays the hold (Pix, card or boleto); empty = the first way the quote offers.
  readonly paymentMethod: '' | 'pix' | 'card' | 'boleto';
};

export type FieldErrors = { readonly [Key in keyof ReservationFormValues]?: string | undefined };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// `isLegalNameRequired`: the CNPJ lookup is down, so the booker types the company's legal name.
export function validateReservation(params: { readonly values: ReservationFormValues; readonly isCpfRequired: boolean; readonly isLegalNameRequired: boolean; readonly isPackageRequired?: boolean; readonly isSecurityDepositTermRequired?: boolean }): FieldErrors {
  const { values } = params;
  const errors: { -readonly [Key in keyof ReservationFormValues]?: string } = {};
  const today = todayIso();
  if (params.isPackageRequired === true && values.packageId === '') errors.packageId = t('forms.validation.choosePackage');
  if (values.guestName.trim().length < 2) errors.guestName = t('common.validation.name');
  if (!isCompletePhone(values.guestPhone)) errors.guestPhone = t('common.validation.phone');
  if (values.guestEmail.trim() !== '' && !EMAIL_PATTERN.test(values.guestEmail.trim())) errors.guestEmail = t('common.validation.email');
  if (params.isCpfRequired && !isValidCpf(values.guestCpf)) errors.guestCpf = t('common.validation.cpf');
  if (values.checkIn === '') errors.checkIn = t('forms.validation.chooseDate');
  else if (values.checkIn < today) errors.checkIn = t('forms.validation.pastDate');
  if (values.checkOut !== '' && values.checkOut < values.checkIn) {
    errors.checkOut = t('forms.validation.checkoutNotBefore');
  }
  if (values.kind === 'lodging' && values.checkOut === '') errors.checkOut = t('forms.validation.chooseCheckout');
  if (values.isCompany) {
    if (detectBrazilianDocumentKind(values.cnpj) !== BRAZILIAN_DOCUMENT_KIND.CNPJ || !isValidBrazilianDocument(values.cnpj)) errors.cnpj = t('forms.validation.cnpj');
    else if (params.isLegalNameRequired && values.legalName.trim().length < 2) errors.legalName = t('forms.validation.legalName');
  }
  if (params.isSecurityDepositTermRequired === true && values.securityDepositTermVersion === '') errors.securityDepositTermVersion = t('payment.securityDeposit.acceptRequired');
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = t('forms.validation.acceptToSend');
  return errors;
}
