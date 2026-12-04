// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState } from 'react';

import { ApiError, describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { ReservationKind } from '../api/types';
import { t } from '../i18n/messages';
import { todayIso } from '../lib/format';
import { isCompletePhone } from '../lib/phoneMask';
import { DEFAULT_PARTY, toPartyBody, type PartyDraft, type PartyLimits } from '../lib/party';
import { beginConversion } from '../lib/marketingContext';
import { trackReservationRequest } from '../lib/tracking';
import { restoreCompanionDocuments, stripCompanionDocuments, mergeRestored, type CompanionDocuments } from '../lib/formDraftSecrets';
import { EMPTY_WELCOME } from '../lib/welcome';
import { useFormDraft, type DraftSplit, type FormDraft } from './useFormDraft';
import { usePartyCompanions, type PartyCompanionsDraft, type PartyCompanionsState } from './usePartyCompanions';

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

export type QuoteFieldErrors = { readonly [Key in keyof QuoteFormValues]?: string | undefined };

// The prototype's quoteErrors: the e-mail is optional, the end date too (a stay still needs it to be priced).
export function validateQuote(values: QuoteFormValues): QuoteFieldErrors {
  const errors: { -readonly [Key in keyof QuoteFormValues]?: string } = {};
  if (values.guestName.trim().length < 2) errors.guestName = t('common.validation.name');
  if (!isCompletePhone(values.guestPhone)) errors.guestPhone = t('common.validation.phone');
  if (values.guestEmail.trim() !== '' && !EMAIL_PATTERN.test(values.guestEmail.trim())) errors.guestEmail = t('forms.validation.emailShort');
  if (values.checkIn === '') errors.checkIn = t('forms.validation.chooseDate');
  else if (values.checkIn < todayIso()) errors.checkIn = t('forms.validation.pastDate');
  if (values.checkOut !== '' && values.checkOut <= values.checkIn) errors.checkOut = t('forms.validation.endAfterStart');
  if (values.kind === 'lodging' && values.checkOut === '') errors.checkOut = t('forms.validation.chooseEndDate');
  return errors;
}

type QuoteDraftState = { readonly values: QuoteFormValues; readonly party: PartyCompanionsDraft };

const PREFER_CURRENT: readonly (keyof QuoteFormValues)[] = ['packageId', 'checkIn', 'checkOut'];

export type QuoteFormState = {
  readonly draft: FormDraft;
  readonly values: QuoteFormValues;
  readonly errors: QuoteFieldErrors;
  readonly isSubmitting: boolean;
  readonly submitError: string | undefined;
  readonly confirmationCode: string | undefined;
  readonly partyState: PartyCompanionsState;
  readonly setPartyLimits: (limits: PartyLimits) => void;
  readonly setField: <TKey extends keyof QuoteFormValues>(key: TKey, value: QuoteFormValues[TKey]) => void;
  // Shows messages on fields another part of the form checked (the launch discount needs the WhatsApp and the e-mail).
  readonly flagFields: (found: QuoteFieldErrors) => void;
  readonly submit: () => Promise<void>;
};

export function useQuoteForm(initial: QuoteFormValues, initialParty: PartyDraft = DEFAULT_PARTY, draftKey = 'quote'): QuoteFormState {
  const [values, setValues] = useState<QuoteFormValues>(initial);
  const partyState = usePartyCompanions(initialParty);
  const limitsRef = useRef<PartyLimits>({});
  const [errors, setErrors] = useState<QuoteFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [confirmationCode, setConfirmationCode] = useState<string | undefined>(undefined);

  const draftSplit: DraftSplit<QuoteDraftState, CompanionDocuments> = {
    extract: (state) => {
      const { safe, documents } = stripCompanionDocuments(state.party.typed);
      return { safe: { values: state.values, party: { ...state.party, typed: safe } }, secret: documents };
    },
    merge: ({ safe, secret }) => ({ values: safe.values, party: { ...safe.party, typed: restoreCompanionDocuments({ drafts: safe.party.typed, documents: secret }) } }),
  };
  const draft = useFormDraft({
    key: draftKey, state: { values, party: partyState.draftState }, split: draftSplit,
    onRestore: (stored) => {
      setValues((current) => mergeRestored({ current, stored: stored.values, preferCurrent: PREFER_CURRENT }));
      const isPartyUntouched = JSON.stringify(partyState.party) === JSON.stringify(initialParty);
      partyState.restoreDraftState({ ...stored.party, party: isPartyUntouched ? stored.party.party : partyState.party });
    },
    onDiscard: () => {
      setValues(initial);
      partyState.restoreDraftState({ party: initialParty, welcome: EMPTY_WELCOME, typed: [] });
      setErrors({});
    },
  });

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
      const marketing = await beginConversion();
      const result = await publicApi.submitQuoteRequest({
        ...marketing.body,
        kind: values.kind, packageId: values.packageId === '' ? null : values.packageId, guestName: values.guestName.trim(), guestPhone: values.guestPhone,
        guestEmail: values.guestEmail.trim() === '' ? null : values.guestEmail.trim(), checkIn: values.checkIn,
        checkOut: values.checkOut === '' ? null : values.checkOut, ...toPartyBody(partyState.party), ...partyState.welcomeBody(), ...partyState.offersBody(), notes: values.notes.trim(), acceptsPrivacy: true,
        ...(partyState.toBodies(false).length > 0 ? { companions: partyState.toBodies(false) } : {}),
        ...(values.couponCode === '' ? {} : { couponCode: values.couponCode }),
      });
      trackReservationRequest(marketing.eventId);
      setConfirmationCode(result.code);
      draft.clear();
    } catch (error: unknown) {
      const couponError = error instanceof ApiError ? error.fieldErrors['couponCode'] : undefined;
      if (couponError === undefined) setSubmitError(describeError(error));
      else {
        setErrors((current) => ({ ...current, couponCode: couponError }));
        document.getElementById('quote-couponCode')?.focus();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return { draft, values, errors, isSubmitting, submitError, confirmationCode, partyState, setPartyLimits: (limits) => { limitsRef.current = limits; }, setField, flagFields: (found) => setErrors((current) => ({ ...current, ...found })), submit };
}
