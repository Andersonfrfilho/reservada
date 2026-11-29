// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';
import { isCompletePhone } from './phoneMask';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CouponLeadValues = { readonly name: string; readonly phone: string; readonly email: string; readonly acceptsPrivacy: boolean };
export type CouponLeadErrors = { readonly [Key in keyof CouponLeadValues]?: string };

// The name is optional; phone, e-mail and the LGPD consent are not.
export function validateCouponLead(values: CouponLeadValues): CouponLeadErrors {
  const errors: { -readonly [Key in keyof CouponLeadValues]?: string } = {};
  if (values.name.trim() !== '' && values.name.trim().length < 2) errors.name = t('forms.coupon.name');
  if (!isCompletePhone(values.phone)) errors.phone = t('forms.coupon.whatsapp');
  if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = t('common.validation.email');
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = t('forms.validation.acceptToReceiveCoupon');
  return errors;
}
