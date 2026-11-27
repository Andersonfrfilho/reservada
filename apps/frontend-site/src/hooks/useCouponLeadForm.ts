// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { CouponGrant } from '../api/types';
import { validateCouponLead, type CouponLeadErrors, type CouponLeadValues } from '../lib/couponLeadValidation';
import { maskPhone } from '../lib/phoneMask';
import { trackCouponRequest } from '../lib/tracking';

const EMPTY: CouponLeadValues = { name: '', phone: '', email: '', acceptsPrivacy: false };

export type CouponLeadFormState = {
  readonly values: CouponLeadValues;
  readonly errors: CouponLeadErrors;
  readonly isSubmitting: boolean;
  readonly submitError: string | undefined;
  readonly grant: CouponGrant | undefined;
  readonly setField: <TKey extends keyof CouponLeadValues>(key: TKey, value: CouponLeadValues[TKey]) => void;
  readonly submit: () => Promise<void>;
};

export function useCouponLeadForm(): CouponLeadFormState {
  const [values, setValues] = useState<CouponLeadValues>(EMPTY);
  const [errors, setErrors] = useState<CouponLeadErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [grant, setGrant] = useState<CouponGrant | undefined>(undefined);

  function setField<TKey extends keyof CouponLeadValues>(key: TKey, value: CouponLeadValues[TKey]): void {
    setValues((current) => ({ ...current, [key]: key === 'phone' ? maskPhone(String(value)) : value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function submit(): Promise<void> {
    const found = validateCouponLead(values);
    setErrors(found);
    const firstInvalid = (Object.keys(found) as (keyof CouponLeadValues)[]).find((key) => found[key] !== undefined);
    if (firstInvalid !== undefined) {
      document.getElementById(`coupon-${firstInvalid}`)?.focus();
      return;
    }
    setIsSubmitting(true);
    setSubmitError(undefined);
    try {
      setGrant(await publicApi.requestCoupon({ name: values.name.trim(), phone: values.phone, email: values.email.trim(), acceptsPrivacy: true }));
      trackCouponRequest();
    } catch (error: unknown) {
      setSubmitError(describeError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return { values, errors, isSubmitting, submitError, grant, setField, submit };
}
