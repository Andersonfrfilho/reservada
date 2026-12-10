// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState } from 'react';

import { useFormDraft, type DraftSplit, type FormDraft } from './useFormDraft';

import { hasAutomaticProfiles, quoteProfile } from '../../../api/src/shared/booking/packageBookingRules';
import type { PackagePricing } from '../../../api/src/shared/booking/packageDetails.types';
import { ApiError, describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { GuestPayment, ReservationHold, ReservationKind } from '../api/types';
import { readCaptchaToken, spendCaptchaToken } from '../captcha/captchaToken';
import { useGuest } from '../context/GuestContext';
import { useIsUndecidedPackageAllowed } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { normalizeBrazilianDocument } from '../lib/brazilianDocuments';
import { restoreCompanionDocuments, stripCompanionDocuments, mergeRestored, type CompanionDocuments } from '../lib/formDraftSecrets';
import { blankGuestOwnData, prefillFromGuest } from '../lib/guestPrefill';
import type { CompanionDraftErrors } from '../lib/companionDrafts';
import { babiesOf, DEFAULT_PARTY, toPartyBody, type PartyDraft, type PartyLimits } from '../lib/party';
import { beginConversion } from '../lib/marketingContext';
import { trackReservationRequest } from '../lib/tracking';
import { validateReservation, type FieldErrors, type ReservationFormValues } from '../lib/reservationValidation';
import { EMPTY_WELCOME } from '../lib/welcome';
import { effectivePaymentMethod, type PayMethod } from '../lib/paymentMethods';
import { usePartyCompanions, type PartyCompanionsDraft, type PartyCompanionsState } from './usePartyCompanions';
import { useCompanyLookup, type CompanyLookupState } from '../showcase/hooks/useCompanyLookup';

const EMPTY_VALUES: ReservationFormValues = {
  kind: 'lodging',
  packageId: '',
  guestName: '',
  guestPhone: '',
  guestEmail: '',
  guestCpf: '',
  checkIn: '',
  checkOut: '',
  notes: '',
  acceptsPrivacy: false,
  isCompany: false,
  cnpj: '',
  legalName: '',
  priceOptionKey: '',
  hasPet: false,
  couponCode: '',
  securityDepositTermVersion: '',
  payInFull: false,
  paymentMethod: '',
};

// Server paths of the company fields and the field each one belongs to.
const SERVER_FIELD_ALIASES: Readonly<Record<string, keyof ReservationFormValues>> = { 'billing.cnpj': 'cnpj', 'billing.legalName': 'legalName' };
const COMPANION_PATH = /^companions\.(\d+)\.(document|phone|name|childAge)$/;

// Refusals on choices the form has no field message for (the way to pay, paying in full, the price option, the pet, the captcha):
// shown as the form's message next to the send button, never stored as an invisible field error.
const SUMMARY_SERVER_FIELDS = ['paymentMethod', 'payInFull', 'priceOptionKey', 'hasPet', 'captchaToken', 'kind'] as const;

function paymentMethodBody(method: PayMethod | undefined): { readonly paymentMethod?: PayMethod } {
  return method === undefined ? {} : { paymentMethod: method };
}

export type SubmitOutcome = 'sent' | 'details' | 'failed';

type InitialValues = Partial<ReservationFormValues> & { readonly party?: PartyDraft };

type ReservationDraftState = { readonly values: ReservationFormValues; readonly party: PartyCompanionsDraft };
type ReservationDraftSecret = { readonly guestCpf: string; readonly cnpj: string; readonly documents: CompanionDocuments };

// Current wins over the draft for what the visitor asked for now (package, dates) and for the account's own data.
const PREFER_CURRENT: readonly (keyof ReservationFormValues)[] = ['guestName', 'guestPhone', 'guestEmail', 'packageId', 'checkIn', 'checkOut'];

export type ReservationFormState = {
  // Kept per mode and package; restored when the same form opens again.
  readonly draft: FormDraft;
  // A signed-in guest who kept no CPF on the account types it for the charge (the provider needs the payer document).
  readonly needsPayerCpf: boolean;
  readonly values: ReservationFormValues;
  readonly errors: FieldErrors;
  readonly isSubmitting: boolean;
  readonly submitError: string | undefined;
  readonly confirmationCode: string | undefined;
  readonly confirmationHold: ReservationHold | undefined;
  readonly confirmationPayment: GuestPayment | undefined;
  readonly confirmationStatusToken: string | undefined;
  readonly lookup: CompanyLookupState;
  readonly partyState: PartyCompanionsState;
  // What the chosen package takes (minimum and maximum of people); set by the dialog on every render.
  readonly setPartyLimits: (limits: PartyLimits) => void;
  // The pricing of the chosen package, set by the dialog on every render: profiles that follow the party pick the option and refuse a party none takes.
  readonly setPricing: (pricing: PackagePricing | undefined) => void;
  // The ways to pay the latest quote offers: only one of them is ever sent.
  readonly setOfferedPaymentMethods: (methods: readonly PayMethod[]) => void;
  // The coupon to send: only one the guest applied and the latest quote did not refuse. A code merely sitting in the field (restored, half typed) is never sent.
  readonly setAppliedCouponCode: (code: string) => void;
  readonly setSecurityDepositTermRequired: (isRequired: boolean) => void;
  readonly setField: <TKey extends keyof ReservationFormValues>(key: TKey, value: ReservationFormValues[TKey]) => void;
  readonly setKind: (kind: ReservationKind) => void;
  // Shows messages on fields another part of the form checked (the launch discount needs the WhatsApp and the e-mail).
  readonly flagFields: (found: FieldErrors) => void;
  // Checks the whole form (focusing the first problem).
  readonly validateDetails: () => boolean;
  readonly submit: () => Promise<SubmitOutcome>;
  readonly reset: () => void;
};

export function useReservationForm(initial: InitialValues = {}, draftKey = 'booking'): ReservationFormState {
  const { guest, refresh } = useGuest();
  // A signed-in guest's account keeps only a hash of the CPF; the payment provider needs the payer's document, so it is asked here unless the guest kept it on the account.
  const [needsPayerCpf, setNeedsPayerCpf] = useState(false);
  useEffect(() => {
    if (guest === undefined) { setNeedsPayerCpf(false); return undefined; }
    let isActive = true;
    publicApi.fetchBillingProfile().then((profile) => { if (isActive) setNeedsPayerCpf(!profile.hasCpf); }).catch(() => { if (isActive) setNeedsPayerCpf(true); });
    return () => { isActive = false; };
  }, [guest]);
  const isUndecidedAllowed = useIsUndecidedPackageAllowed();
  const { party: initialParty, ...initialValues } = initial;
  const [values, setValues] = useState<ReservationFormValues>(() => ({ ...EMPTY_VALUES, ...initialValues }));
  const partyState = usePartyCompanions(initialParty ?? DEFAULT_PARTY);
  const limitsRef = useRef<PartyLimits>({});
  const pricingRef = useRef<PackagePricing | undefined>(undefined);
  const offeredMethodsRef = useRef<readonly PayMethod[]>([]);
  const appliedCouponRef = useRef('');
  // The quote says the stay falls inside the cancellation deadline: the deposit term must be ticked before sending.
  const isTermRequiredRef = useRef(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [confirmationCode, setConfirmationCode] = useState<string | undefined>(undefined);
  const [confirmationHold, setConfirmationHold] = useState<ReservationHold | undefined>(undefined);
  const [confirmationPayment, setConfirmationPayment] = useState<GuestPayment | undefined>(undefined);
  const [confirmationStatusToken, setConfirmationStatusToken] = useState<string | undefined>(undefined);
  const lookup = useCompanyLookup(values.isCompany ? values.cnpj : '');
  const isLegalNameRequired = lookup.status === 'done' && lookup.lookup.status === 'unavailable';

  useEffect(() => {
    if (guest === undefined) return;
    setValues((current) => prefillFromGuest({ values: current, guest }));
  }, [guest]);

  const draftSplit: DraftSplit<ReservationDraftState, ReservationDraftSecret> = {
    extract: (state) => {
      const { safe, documents } = stripCompanionDocuments(state.party.typed);
      const blanked = blankGuestOwnData({ values: state.values, guest });
      return { safe: { values: { ...blanked, guestCpf: '', cnpj: '', acceptsPrivacy: false, securityDepositTermVersion: '' }, party: { ...state.party, typed: safe } }, secret: { guestCpf: state.values.guestCpf, cnpj: state.values.cnpj, documents } };
    },
    merge: ({ safe, secret }) => ({
      values: { ...safe.values, guestCpf: secret?.guestCpf ?? '', cnpj: secret?.cnpj ?? '' },
      party: { ...safe.party, typed: restoreCompanionDocuments({ drafts: safe.party.typed, documents: secret?.documents }) },
    }),
  };
  const draft = useFormDraft({
    key: draftKey, state: { values, party: partyState.draftState }, split: draftSplit,
    onRestore: (stored) => {
      setValues((current) => mergeRestored({ current, stored: stored.values, preferCurrent: PREFER_CURRENT }));
      const isPartyUntouched = JSON.stringify(partyState.party) === JSON.stringify(DEFAULT_PARTY);
      partyState.restoreDraftState({ ...stored.party, party: isPartyUntouched ? stored.party.party : partyState.party });
    },
    onDiscard: () => {
      setValues(prefillFromGuest({ values: { ...EMPTY_VALUES, ...initialValues }, guest }));
      partyState.restoreDraftState({ party: initialParty ?? DEFAULT_PARTY, welcome: EMPTY_WELCOME, typed: [] });
      setErrors({});
    },
  });

  function setField<TKey extends keyof ReservationFormValues>(key: TKey, value: ReservationFormValues[TKey]): void {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function flagFields(found: FieldErrors): void {
    setErrors((current) => ({ ...current, ...found }));
  }

  function setKind(kind: ReservationKind): void {
    setValues((current) => ({ ...current, kind, packageId: '', checkOut: kind === current.kind ? current.checkOut : '' }));
    setErrors({});
  }

  function validateDetails(): boolean {
    const found: FieldErrors = { ...validateReservation({ values, isCpfRequired: guest === undefined || needsPayerCpf, isLegalNameRequired, isPackageRequired: !isUndecidedAllowed, isSecurityDepositTermRequired: isTermRequiredRef.current }) };
    const refusedByLookup = values.isCompany && lookup.status === 'done' && lookup.lookup.status === 'found' && !lookup.lookup.isActive;
    const withLookup: FieldErrors = refusedByLookup && found.cnpj === undefined ? { ...found, cnpj: t('forms.validation.cnpjInactive') } : found;
    setErrors(withLookup);
    const firstInvalidField = (Object.keys(withLookup) as (keyof FieldErrors)[]).find((key) => withLookup[key] !== undefined);
    const isPartyValid = partyState.validate({ isCompany: values.isCompany, limits: limitsRef.current }) && isProfileFound();
    if (firstInvalidField !== undefined) document.getElementById(firstInvalidField)?.focus();
    else if (!isPartyValid) document.getElementById('resParty')?.focus();
    return firstInvalidField === undefined && isPartyValid;
  }

  function automaticProfile() {
    const pricing = pricingRef.current;
    if (pricing === undefined || !hasAutomaticProfiles(pricing)) return undefined;
    const { adults, children } = partyState.party;
    return { profile: quoteProfile({ pricing, party: { adults, children, hasPet: values.hasPet, babies: babiesOf(partyState.party) } })?.profile };
  }

  function isProfileFound(): boolean {
    const automatic = automaticProfile();
    if (automatic === undefined || automatic.profile !== undefined) return true;
    partyState.setPartyErrors({ total: t('stay.rules.profileNoMatch') });
    return false;
  }

  function buildBody() {
    const automatic = automaticProfile();
    const optionKey = automatic === undefined ? values.priceOptionKey : automatic.profile?.key ?? '';
    const cnpj = normalizeBrazilianDocument(values.cnpj);
    const legalName = values.legalName.trim();
    return {
      kind: values.kind,
      packageId: values.packageId === '' ? null : values.packageId,
      guestName: values.guestName.trim(),
      guestPhone: values.guestPhone,
      guestEmail: values.guestEmail.trim() === '' ? null : values.guestEmail.trim(),
      ...(guest === undefined ? { guestCpf: values.guestCpf.replace(/\D/g, '') } : needsPayerCpf ? { payerCpf: values.guestCpf.replace(/\D/g, '') } : {}),
      checkIn: values.checkIn,
      checkOut: values.checkOut === '' ? null : values.checkOut,
      ...toPartyBody(partyState.party), ...partyState.welcomeBody(), ...partyState.offersBody(),
      notes: values.notes.trim(),
      ...(optionKey === '' ? {} : { priceOptionKey: optionKey }),
      ...(automatic !== undefined ? { hasPet: values.hasPet } : {}),
      ...(appliedCouponRef.current === '' ? {} : { couponCode: appliedCouponRef.current }),
      ...(values.payInFull ? { payInFull: true } : {}),
      ...paymentMethodBody(effectivePaymentMethod({ chosen: values.paymentMethod, offered: offeredMethodsRef.current })),
      ...(values.securityDepositTermVersion === '' ? {} : { securityDepositTermVersion: values.securityDepositTermVersion }),
      acceptsPrivacy: true as const,
      ...(values.isCompany ? { billing: { kind: 'company' as const, cnpj, ...(isLegalNameRequired && legalName !== '' ? { legalName } : {}) } } : {}),
      ...(partyState.toBodies(values.isCompany).length > 0 ? { companions: partyState.toBodies(values.isCompany) } : {}),
    };
  }

  // Server refusals come keyed by path: the company fields belong to the first step, `companions.N.*` to the second.
  function applyServerErrors(fieldErrors: Readonly<Record<string, string>>): SubmitOutcome | undefined {
    const summaryMessage = SUMMARY_SERVER_FIELDS.map((field) => fieldErrors[field]).find((message) => message !== undefined);
    if (summaryMessage !== undefined) {
      setSubmitError(summaryMessage);
      return 'failed';
    }
    const companionIssues: Record<number, CompanionDraftErrors> = {};
    let hasCompanionIssue = false;
    for (const [path, message] of Object.entries(fieldErrors)) {
      const match = COMPANION_PATH.exec(path);
      const draft = match === null ? undefined : partyState.toBodies(values.isCompany)[Number(match[1])];
      const sentDraft = draft === undefined ? undefined : partyState.drafts.find((candidate) => candidate.ageGroup === draft.ageGroup && candidate.slot === draft.slot);
      if (match === null || sentDraft === undefined) continue;
      companionIssues[sentDraft.key] = { ...companionIssues[sentDraft.key], [match[2] as keyof CompanionDraftErrors]: message };
      hasCompanionIssue = true;
    }
    if (hasCompanionIssue) {
      partyState.setCompanionErrors(companionIssues);
      return 'details';
    }
    const detailIssues: Record<string, string> = {};
    const partyMessage = fieldErrors['guests'] ?? fieldErrors['adults'] ?? fieldErrors['childrenAges'] ?? fieldErrors['children'];
    if (partyMessage !== undefined) partyState.setPartyErrors({ total: partyMessage });
    for (const [path, message] of Object.entries(fieldErrors)) {
      const key = SERVER_FIELD_ALIASES[path] ?? (path in EMPTY_VALUES ? (path as keyof ReservationFormValues) : undefined);
      if (key !== undefined) detailIssues[key] = message;
    }
    if (Object.keys(detailIssues).length === 0) return partyMessage === undefined ? undefined : 'details';
    setErrors(detailIssues);
    document.getElementById(Object.keys(detailIssues)[0] ?? '')?.focus();
    return 'details';
  }

  async function submit(): Promise<SubmitOutcome> {
    if (!validateDetails()) return 'details';
    setIsSubmitting(true);
    setSubmitError(undefined);
    try {
      const marketing = await beginConversion();
      const captchaToken = readCaptchaToken();
      const result = await publicApi.submitReservationRequest({ ...buildBody(), ...marketing.body, ...(captchaToken === undefined ? {} : { captchaToken }) });
      trackReservationRequest(marketing.eventId);
      setConfirmationCode(result.code);
      setConfirmationHold(result.hold ?? undefined);
      setConfirmationPayment(result.payment ?? undefined);
      setConfirmationStatusToken(result.statusToken);
      draft.clear();
      await refresh().catch(() => undefined);
      return 'sent';
    } catch (error: unknown) {
      const outcome = error instanceof ApiError ? applyServerErrors(error.fieldErrors) : undefined;
      if (outcome !== undefined) return outcome;
      setSubmitError(describeError(error));
      return 'failed';
    } finally {
      spendCaptchaToken();
      setIsSubmitting(false);
    }
  }

  function reset(): void {
    setValues((current) => ({ ...EMPTY_VALUES, guestName: current.guestName, guestEmail: current.guestEmail, guestCpf: current.guestCpf, guestPhone: current.guestPhone }));
    partyState.reset();
    setConfirmationCode(undefined);
    setConfirmationHold(undefined);
    setConfirmationPayment(undefined);
    setConfirmationStatusToken(undefined);
  }

  return {
    draft, needsPayerCpf, values, errors, isSubmitting, submitError, confirmationCode, confirmationHold, confirmationPayment, confirmationStatusToken, lookup, partyState, setPartyLimits: (limits) => { limitsRef.current = limits; }, setPricing: (pricing) => { pricingRef.current = pricing; }, setOfferedPaymentMethods: (methods) => { offeredMethodsRef.current = methods; }, setAppliedCouponCode: (code) => { appliedCouponRef.current = code; }, setSecurityDepositTermRequired: (isRequired) => { isTermRequiredRef.current = isRequired; }, setField, setKind, flagFields, validateDetails, submit, reset,
  };
}
