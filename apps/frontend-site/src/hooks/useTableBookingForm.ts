// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { OrderLineBody, SiteBookingResult } from '../api/types';
import { useGuest } from '../context/GuestContext';
import { DEFAULT_PARTY, partyTotal, toPartyBody } from '../lib/party';
import { restoreCompanionDocuments, stripCompanionDocuments, mergeRestored, type CompanionDocuments } from '../lib/formDraftSecrets';
import { blankGuestOwnData, prefillFromGuest } from '../lib/guestPrefill';
import { EMPTY_WELCOME } from '../lib/welcome';
import { validateTableBooking, type TableBookingErrors, type TableBookingValues } from '../lib/tableBookingValidation';
import { beginConversion } from '../lib/marketingContext';
import { trackOrderSent, trackReservationRequest } from '../lib/tracking';
import { MAXIMUM_TABLE_PEOPLE } from '../lib/tableBookingValidation';
import { useFormDraft, type DraftSplit, type FormDraft } from './useFormDraft';
import { usePartyCompanions, type PartyCompanionsDraft, type PartyCompanionsState } from './usePartyCompanions';

const EMPTY_VALUES: TableBookingValues = { date: '', time: '', guestName: '', guestPhone: '', guestEmail: '', guestCpf: '', notes: '', acceptsPrivacy: false };

type TableDraftState = { readonly values: TableBookingValues; readonly party: PartyCompanionsDraft };
type TableDraftSecret = { readonly guestCpf: string; readonly documents: CompanionDocuments };

const PREFER_CURRENT: readonly (keyof TableBookingValues)[] = ['guestName', 'guestPhone', 'guestEmail'];

export type TableBookingForm = {
  readonly draft: FormDraft;
  readonly values: TableBookingValues;
  readonly errors: TableBookingErrors;
  readonly isSubmitting: boolean;
  readonly submitError: string | undefined;
  readonly result: SiteBookingResult | undefined;
  readonly partyState: PartyCompanionsState;
  readonly setField: <TKey extends keyof TableBookingValues>(key: TKey, value: TableBookingValues[TKey]) => void;
  readonly submit: (items: readonly OrderLineBody[]) => Promise<void>;
  readonly validateTableStep: () => boolean;
};

export function useTableBookingForm(): TableBookingForm {
  const { guest, refresh } = useGuest();
  const [values, setValues] = useState<TableBookingValues>(EMPTY_VALUES);
  const partyState = usePartyCompanions(DEFAULT_PARTY);
  const [errors, setErrors] = useState<TableBookingErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [result, setResult] = useState<SiteBookingResult | undefined>(undefined);

  useEffect(() => {
    if (guest === undefined) return;
    setValues((current) => prefillFromGuest({ values: current, guest }));
  }, [guest]);

  const draftSplit: DraftSplit<TableDraftState, TableDraftSecret> = {
    extract: (state) => {
      const { safe, documents } = stripCompanionDocuments(state.party.typed);
      return { safe: { values: { ...blankGuestOwnData({ values: state.values, guest }), guestCpf: '', acceptsPrivacy: false }, party: { ...state.party, typed: safe } }, secret: { guestCpf: state.values.guestCpf, documents } };
    },
    merge: ({ safe, secret }) => ({
      values: { ...safe.values, guestCpf: secret?.guestCpf ?? '' },
      party: { ...safe.party, typed: restoreCompanionDocuments({ drafts: safe.party.typed, documents: secret?.documents }) },
    }),
  };
  const draft = useFormDraft({
    key: 'table', state: { values, party: partyState.draftState }, split: draftSplit,
    onRestore: (stored) => {
      setValues((current) => mergeRestored({ current, stored: stored.values, preferCurrent: PREFER_CURRENT }));
      partyState.restoreDraftState(stored.party);
    },
    onDiscard: () => {
      setValues(prefillFromGuest({ values: EMPTY_VALUES, guest }));
      partyState.restoreDraftState({ party: DEFAULT_PARTY, welcome: EMPTY_WELCOME, typed: [] });
      setErrors({});
    },
  });

  function setField<TKey extends keyof TableBookingValues>(key: TKey, value: TableBookingValues[TKey]): void {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  // Checks everything the first step asks for (consent is asked on the review step); focuses the first invalid field.
  function validateTableStep(): boolean {
    const found = validateTableBooking({ values: { ...values, acceptsPrivacy: true }, isCpfRequired: guest === undefined });
    setErrors(found);
    const firstInvalid = (Object.keys(found) as (keyof TableBookingErrors)[]).find((key) => found[key] !== undefined);
    const isPartyValid = partyState.validate({ isCompany: false, limits: { maximum: MAXIMUM_TABLE_PEOPLE } });
    if (firstInvalid !== undefined) document.getElementById(firstInvalid === 'date' ? 'tableDate' : firstInvalid === 'time' ? 'tableTime' : firstInvalid)?.focus();
    else if (!isPartyValid) document.getElementById('tableParty')?.focus();
    return firstInvalid === undefined && isPartyValid;
  }

  async function submit(items: readonly OrderLineBody[]): Promise<void> {
    const found = validateTableBooking({ values, isCpfRequired: guest === undefined });
    setErrors(found);
    const firstInvalid = (Object.keys(found) as (keyof TableBookingErrors)[]).find((key) => found[key] !== undefined);
    if (firstInvalid !== undefined || partyTotal(partyState.party) > MAXIMUM_TABLE_PEOPLE) {
      if (firstInvalid !== undefined) document.getElementById(firstInvalid === 'date' ? 'tableDate' : firstInvalid === 'time' ? 'tableTime' : firstInvalid)?.focus();
      return;
    }
    setIsSubmitting(true);
    setSubmitError(undefined);
    try {
      const marketing = await beginConversion();
      const booked = await publicApi.submitTableBooking({
        ...marketing.body,
        guestName: values.guestName.trim(), guestPhone: values.guestPhone, guestEmail: values.guestEmail.trim() === '' ? null : values.guestEmail.trim(),
        ...(guest === undefined ? { guestCpf: values.guestCpf.replace(/\D/g, '') } : {}),
        date: values.date, time: values.time, ...toPartyBody(partyState.party), ...partyState.welcomeBody(), ...partyState.offersBody(), notes: values.notes.trim(), items, acceptsPrivacy: true,
        ...(partyState.toBodies(false).length > 0 ? { companions: partyState.toBodies(false) } : {}),
      });
      if (items.length > 0) trackOrderSent(marketing.eventId);
      else trackReservationRequest(marketing.eventId);
      setResult(booked);
      draft.clear();
      await refresh().catch(() => undefined);
    } catch (error: unknown) {
      setSubmitError(describeError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return { draft, values, errors, isSubmitting, submitError, result, partyState, setField, submit, validateTableStep };
}
