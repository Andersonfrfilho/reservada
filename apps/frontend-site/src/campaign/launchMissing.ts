// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { validateCouponLead, type CouponLeadValues } from '../lib/couponLeadValidation';
import { t } from '../i18n/messages';

export type LaunchMissingFields = { readonly phone?: string; readonly email?: string };

export type LaunchMissing = {
  // Shown next to the "apply" button.
  readonly message: string;
  // Shown on the form's own fields, which read "optional" for the e-mail.
  readonly fields: LaunchMissingFields;
};

// What the launch discount still needs from the booking form's contact, or undefined when the WhatsApp and the e-mail are there.
export function findLaunchMissing(params: { readonly contact: CouponLeadValues; readonly percent: number }): LaunchMissing | undefined {
  const found = validateCouponLead(params.contact);
  const isPhoneMissing = found.phone !== undefined;
  const isEmailMissing = found.email !== undefined;
  if (!isPhoneMissing && !isEmailMissing) return undefined;
  const fields: LaunchMissingFields = {
    ...(isPhoneMissing ? { phone: t('campaign.coupon.phoneForDiscount', { percent: params.percent }) } : {}),
    ...(isEmailMissing ? { email: t('campaign.coupon.emailForDiscount', { percent: params.percent }) } : {}),
  };
  if (isPhoneMissing && isEmailMissing) return { message: t('campaign.coupon.launchMissing'), fields };
  return { message: t(isPhoneMissing ? 'campaign.coupon.launchMissingPhone' : 'campaign.coupon.launchMissingEmail'), fields };
}
