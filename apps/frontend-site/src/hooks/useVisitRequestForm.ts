// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { todayIso } from '../lib/format';
import { newMarketingEventId, trackReservationRequest } from '../lib/tracking';
import { useFormDraft, type FormDraft } from './useFormDraft';
import { validateVisitRequest, type VisitFieldErrors, type VisitFormValues } from '../lib/visitRequestValidation';

const INITIAL: VisitFormValues = {
  guestName: '', guestPhone: '', eventDate: '', guests: '', occasionKind: 'wedding', occasionNote: '', visitDate: '', visitTime: '', message: '', acceptsPrivacy: false,
};

export type VisitRequestFormState = {
  readonly draft: FormDraft;
  readonly values: VisitFormValues;
  readonly errors: VisitFieldErrors;
  readonly isSubmitting: boolean;
  readonly submitError: string | undefined;
  readonly confirmationCode: string | undefined;
  readonly setField: <TKey extends keyof VisitFormValues>(key: TKey, value: VisitFormValues[TKey]) => void;
  readonly submit: () => Promise<void>;
};

export function useVisitRequestForm(blockedDays: ReadonlySet<string>): VisitRequestFormState {
  const [values, setValues] = useState<VisitFormValues>(INITIAL);
  const [errors, setErrors] = useState<VisitFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [confirmationCode, setConfirmationCode] = useState<string | undefined>(undefined);
  const isSending = useRef(false);
  const draft = useFormDraft({
    key: 'visit', state: { ...values, acceptsPrivacy: false },
    onRestore: (stored) => setValues({ ...stored, acceptsPrivacy: false }),
    onDiscard: () => { setValues(INITIAL); setErrors({}); },
  });

  function setField<TKey extends keyof VisitFormValues>(key: TKey, value: VisitFormValues[TKey]): void {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function submit(): Promise<void> {
    if (isSending.current) return;
    const found = validateVisitRequest({ values, today: todayIso(), blockedDays });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    isSending.current = true;
    setIsSubmitting(true);
    setSubmitError(undefined);
    try {
      const result = await publicApi.submitVisitRequest({
        guestName: values.guestName.trim(), guestPhone: values.guestPhone, eventDate: values.eventDate, guests: Number(values.guests), occasionKind: values.occasionKind,
        ...(values.occasionNote.trim() === '' ? {} : { occasionNote: values.occasionNote.trim() }),
        ...(values.visitDate === '' ? {} : { visitDate: values.visitDate }), ...(values.visitTime === '' ? {} : { visitTime: values.visitTime }),
        message: values.message.trim(), acceptsPrivacy: true,
      });
      trackReservationRequest(newMarketingEventId());
      setConfirmationCode(result.code);
      draft.clear();
    } catch (caught) {
      setSubmitError(describeError(caught));
    } finally {
      isSending.current = false;
      setIsSubmitting(false);
    }
  }

  return { draft, values, errors, isSubmitting, submitError, confirmationCode, setField, submit };
}
