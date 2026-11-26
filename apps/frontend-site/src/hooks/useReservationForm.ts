// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { ApiError, describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { ReservationKind } from '../api/types';
import { useGuest } from '../context/GuestContext';
import { maskPhone, stripCountryCode } from '../lib/phoneMask';
import { trackLead } from '../lib/tracking';
import { validateReservation, type FieldErrors, type ReservationFormValues } from '../lib/reservationValidation';

const EMPTY_VALUES: ReservationFormValues = {
  kind: 'lodging',
  packageId: '',
  guestName: '',
  guestPhone: '',
  guestEmail: '',
  guestCpf: '',
  checkIn: '',
  checkOut: '',
  guests: '2',
  notes: '',
  acceptsPrivacy: false,
};

export type ReservationFormState = {
  readonly values: ReservationFormValues;
  readonly errors: FieldErrors;
  readonly isSubmitting: boolean;
  readonly submitError: string | undefined;
  readonly confirmationCode: string | undefined;
  readonly setField: <TKey extends keyof ReservationFormValues>(key: TKey, value: ReservationFormValues[TKey]) => void;
  readonly setKind: (kind: ReservationKind) => void;
  readonly submit: () => Promise<void>;
  readonly reset: () => void;
};

export function useReservationForm(initial: Partial<ReservationFormValues> = {}): ReservationFormState {
  const { guest, refresh } = useGuest();
  const [values, setValues] = useState<ReservationFormValues>(() => ({ ...EMPTY_VALUES, ...initial }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [confirmationCode, setConfirmationCode] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (guest === undefined) return;
    setValues((current) => ({
      ...current,
      guestName: current.guestName === '' ? guest.name : current.guestName,
      guestEmail: current.guestEmail === '' ? (guest.email ?? '') : current.guestEmail,
      guestPhone: current.guestPhone === '' ? maskPhone(stripCountryCode(guest.phone)) : current.guestPhone,
    }));
  }, [guest]);

  function setField<TKey extends keyof ReservationFormValues>(key: TKey, value: ReservationFormValues[TKey]): void {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function setKind(kind: ReservationKind): void {
    setValues((current) => ({ ...current, kind, packageId: '', checkOut: kind === current.kind ? current.checkOut : '' }));
    setErrors({});
  }

  async function submit(): Promise<void> {
    const found = validateReservation({ values, isCpfRequired: guest === undefined });
    setErrors(found);
    const firstInvalidField = (Object.keys(found) as (keyof FieldErrors)[]).find((key) => found[key] !== undefined);
    if (firstInvalidField !== undefined) {
      document.getElementById(firstInvalidField)?.focus();
      return;
    }
    setIsSubmitting(true);
    setSubmitError(undefined);
    try {
      const result = await publicApi.submitReservationRequest({
        kind: values.kind,
        packageId: values.packageId === '' ? null : values.packageId,
        guestName: values.guestName.trim(),
        guestPhone: values.guestPhone,
        guestEmail: values.guestEmail.trim() === '' ? null : values.guestEmail.trim(),
        ...(guest === undefined ? { guestCpf: values.guestCpf.replace(/\D/g, '') } : {}),
        checkIn: values.checkIn,
        checkOut: values.checkOut === '' ? null : values.checkOut,
        guests: Number(values.guests),
        notes: values.notes.trim(),
        acceptsPrivacy: true,
      });
      trackLead();
      setConfirmationCode(result.code);
      await refresh().catch(() => undefined);
    } catch (error: unknown) {
      const refused = error instanceof ApiError ? Object.keys(error.fieldErrors).filter((key) => key in EMPTY_VALUES) : [];
      if (error instanceof ApiError && refused.length > 0) {
        setErrors(error.fieldErrors);
        document.getElementById(refused[0] ?? '')?.focus();
        return;
      }
      setSubmitError(describeError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  function reset(): void {
    setValues((current) => ({ ...EMPTY_VALUES, guestName: current.guestName, guestEmail: current.guestEmail, guestCpf: current.guestCpf, guestPhone: current.guestPhone }));
    setConfirmationCode(undefined);
  }

  return { values, errors, isSubmitting, submitError, confirmationCode, setField, setKind, submit, reset };
}
