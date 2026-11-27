// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { OrderLineBody, SiteBookingResult } from '../api/types';
import { useGuest } from '../context/GuestContext';
import { maskPhone, stripCountryCode } from '../lib/phoneMask';
import { validateTableBooking, type TableBookingErrors, type TableBookingValues } from '../lib/tableBookingValidation';
import { trackLead } from '../lib/tracking';

const EMPTY_VALUES: TableBookingValues = { date: '', time: '', people: 2, guestName: '', guestPhone: '', guestEmail: '', guestCpf: '', notes: '', acceptsPrivacy: false };

export type TableBookingForm = {
  readonly values: TableBookingValues;
  readonly errors: TableBookingErrors;
  readonly isSubmitting: boolean;
  readonly submitError: string | undefined;
  readonly result: SiteBookingResult | undefined;
  readonly setField: <TKey extends keyof TableBookingValues>(key: TKey, value: TableBookingValues[TKey]) => void;
  readonly submit: (items: readonly OrderLineBody[]) => Promise<void>;
  readonly validateTableStep: () => boolean;
};

export function useTableBookingForm(): TableBookingForm {
  const { guest, refresh } = useGuest();
  const [values, setValues] = useState<TableBookingValues>(EMPTY_VALUES);
  const [errors, setErrors] = useState<TableBookingErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [result, setResult] = useState<SiteBookingResult | undefined>(undefined);

  useEffect(() => {
    if (guest === undefined) return;
    setValues((current) => ({
      ...current,
      guestName: current.guestName === '' ? guest.name : current.guestName,
      guestEmail: current.guestEmail === '' ? (guest.email ?? '') : current.guestEmail,
      guestPhone: current.guestPhone === '' ? maskPhone(stripCountryCode(guest.phone)) : current.guestPhone,
    }));
  }, [guest]);

  function setField<TKey extends keyof TableBookingValues>(key: TKey, value: TableBookingValues[TKey]): void {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  // Checks everything the first step asks for (consent is asked on the review step); focuses the first invalid field.
  function validateTableStep(): boolean {
    const found = validateTableBooking({ values: { ...values, acceptsPrivacy: true }, isCpfRequired: guest === undefined });
    setErrors(found);
    const firstInvalid = (Object.keys(found) as (keyof TableBookingErrors)[]).find((key) => found[key] !== undefined);
    if (firstInvalid !== undefined) document.getElementById(firstInvalid === 'date' ? 'tableDate' : firstInvalid === 'time' ? 'tableTime' : firstInvalid)?.focus();
    return firstInvalid === undefined;
  }

  async function submit(items: readonly OrderLineBody[]): Promise<void> {
    const found = validateTableBooking({ values, isCpfRequired: guest === undefined });
    setErrors(found);
    const firstInvalid = (Object.keys(found) as (keyof TableBookingErrors)[]).find((key) => found[key] !== undefined);
    if (firstInvalid !== undefined) {
      document.getElementById(firstInvalid === 'date' ? 'tableDate' : firstInvalid === 'time' ? 'tableTime' : firstInvalid)?.focus();
      return;
    }
    setIsSubmitting(true);
    setSubmitError(undefined);
    try {
      const booked = await publicApi.submitTableBooking({
        guestName: values.guestName.trim(), guestPhone: values.guestPhone, guestEmail: values.guestEmail.trim() === '' ? null : values.guestEmail.trim(),
        ...(guest === undefined ? { guestCpf: values.guestCpf.replace(/\D/g, '') } : {}),
        date: values.date, time: values.time, people: values.people, notes: values.notes.trim(), items, acceptsPrivacy: true,
      });
      trackLead();
      setResult(booked);
      await refresh().catch(() => undefined);
    } catch (error: unknown) {
      setSubmitError(describeError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return { values, errors, isSubmitting, submitError, result, setField, submit, validateTableStep };
}
