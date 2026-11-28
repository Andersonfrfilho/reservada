// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { ReservationKind } from '../api/types';
import { todayIso } from '../lib/format';
import { isCompletePhone } from '../lib/phoneMask';
import { DEFAULT_PARTY, toPartyBody, type PartyDraft, type PartyLimits } from '../lib/party';
import { trackLead } from '../lib/tracking';
import { usePartyCompanions, type PartyCompanionsState } from './usePartyCompanions';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type QuoteFormValues = {
  readonly kind: ReservationKind;
  readonly packageId: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string;
  readonly notes: string;
  readonly couponCode: string;
};

export type QuoteFieldErrors = { readonly [Key in keyof QuoteFormValues]?: string };

// The prototype's quoteErrors: the e-mail is optional, the end date too (a stay still needs it to be priced).
export function validateQuote(values: QuoteFormValues): QuoteFieldErrors {
  const errors: { -readonly [Key in keyof QuoteFormValues]?: string } = {};
  if (values.guestName.trim().length < 2) errors.guestName = 'Informe seu nome.';
  if (!isCompletePhone(values.guestPhone)) errors.guestPhone = 'Informe o telefone com DDD.';
  if (values.guestEmail.trim() !== '' && !EMAIL_PATTERN.test(values.guestEmail.trim())) errors.guestEmail = 'E-mail inválido.';
  if (values.checkIn === '') errors.checkIn = 'Escolha a data.';
  else if (values.checkIn < todayIso()) errors.checkIn = 'A data não pode estar no passado.';
  if (values.checkOut !== '' && values.checkOut <= values.checkIn) errors.checkOut = 'A data final precisa ser depois da inicial.';
  if (values.kind === 'lodging' && values.checkOut === '') errors.checkOut = 'Escolha a data final.';
  return errors;
}

export type QuoteFormState = {
  readonly values: QuoteFormValues;
  readonly errors: QuoteFieldErrors;
  readonly isSubmitting: boolean;
  readonly submitError: string | undefined;
  readonly confirmationCode: string | undefined;
  readonly partyState: PartyCompanionsState;
  readonly setPartyLimits: (limits: PartyLimits) => void;
  readonly setField: <TKey extends keyof QuoteFormValues>(key: TKey, value: QuoteFormValues[TKey]) => void;
  readonly submit: () => Promise<void>;
};

export function useQuoteForm(initial: QuoteFormValues, initialParty: PartyDraft = DEFAULT_PARTY): QuoteFormState {
  const [values, setValues] = useState<QuoteFormValues>(initial);
  const partyState = usePartyCompanions(initialParty);
  const limitsRef = useRef<PartyLimits>({});
  const [errors, setErrors] = useState<QuoteFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [confirmationCode, setConfirmationCode] = useState<string | undefined>(undefined);

  function setField<TKey extends keyof QuoteFormValues>(key: TKey, value: QuoteFormValues[TKey]): void {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function submit(): Promise<void> {
    const found = validateQuote(values);
    setErrors(found);
    const firstInvalid = (Object.keys(found) as (keyof QuoteFormValues)[]).find((key) => found[key] !== undefined);
    const isPartyValid = partyState.validate({ isCompany: false, limits: limitsRef.current });
    if (firstInvalid !== undefined) {
      document.getElementById(firstInvalid === 'checkIn' || firstInvalid === 'checkOut' ? 'quoteDates' : `quote-${firstInvalid}`)?.focus();
      return;
    }
    if (!isPartyValid) {
      document.getElementById('quoteParty')?.focus();
      return;
    }
    setIsSubmitting(true);
    setSubmitError(undefined);
    try {
      const result = await publicApi.submitQuoteRequest({
        kind: values.kind, packageId: values.packageId === '' ? null : values.packageId, guestName: values.guestName.trim(), guestPhone: values.guestPhone,
        guestEmail: values.guestEmail.trim() === '' ? null : values.guestEmail.trim(), checkIn: values.checkIn,
        checkOut: values.checkOut === '' ? null : values.checkOut, ...toPartyBody(partyState.party), ...partyState.welcomeBody(), ...partyState.offersBody(), notes: values.notes.trim(), acceptsPrivacy: true,
        ...(partyState.toBodies(false).length > 0 ? { companions: partyState.toBodies(false) } : {}),
        ...(values.couponCode === '' ? {} : { couponCode: values.couponCode }),
      });
      trackLead();
      setConfirmationCode(result.code);
    } catch (error: unknown) {
      setSubmitError(describeError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return { values, errors, isSubmitting, submitError, confirmationCode, partyState, setPartyLimits: (limits) => { limitsRef.current = limits; }, setField, submit };
}
