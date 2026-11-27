// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isCompletePhone } from './phoneMask';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CouponLeadValues = { readonly name: string; readonly phone: string; readonly email: string; readonly acceptsPrivacy: boolean };
export type CouponLeadErrors = { readonly [Key in keyof CouponLeadValues]?: string };

// The name is optional; phone, e-mail and the LGPD consent are not.
export function validateCouponLead(values: CouponLeadValues): CouponLeadErrors {
  const errors: { -readonly [Key in keyof CouponLeadValues]?: string } = {};
  if (values.name.trim() !== '' && values.name.trim().length < 2) errors.name = 'Informe o nome completo ou deixe em branco.';
  if (!isCompletePhone(values.phone)) errors.phone = 'Informe o WhatsApp com DDD.';
  if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = 'Informe um e-mail válido.';
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = 'É preciso aceitar para receber o cupom.';
  return errors;
}
