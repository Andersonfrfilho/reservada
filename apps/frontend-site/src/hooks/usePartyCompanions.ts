// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, useState } from 'react';

import { fillNextSlot } from '../lib/companionHistoryFill';
import { todayIso } from '../lib/format';
import type { CompanionHistoryEntry } from '../../../api/src/shared/booking/companionHistory';
import { buildSlotDrafts, toCompanionBodies, validateDrafts, type CompanionDraft, type CompanionDraftErrors } from '../lib/companionDrafts';
import { validateParty, withAge, type PartyDraft, type PartyErrors, type PartyLimits } from '../lib/party';
import type { GuestCompanionBody } from '../api/types';
import { t } from '../i18n/messages';
import { EMPTY_WELCOME, toWelcomeBody, validateWelcome, type WelcomeBody, type WelcomeDraft, type WelcomeErrors } from '../lib/welcome';

// What the form keeps as a draft: who comes and what was typed about each person (consent is never part of it).
export type PartyCompanionsDraft = { readonly party: PartyDraft; readonly welcome: WelcomeDraft; readonly typed: readonly CompanionDraft[] };

export type PartyCompanionsState = {
  readonly draftState: PartyCompanionsDraft;
  readonly restoreDraftState: (draft: PartyCompanionsDraft) => void;
  readonly party: PartyDraft;
  readonly welcome: WelcomeDraft;
  readonly welcomeErrors: WelcomeErrors;
  readonly setWelcome: (welcome: WelcomeDraft) => void;
  readonly welcomeBody: () => WelcomeBody;
  // Separate opt-in to personalised offers; unticked by default and only sent when ticked.
  readonly offersConsent: boolean;
  readonly setOffersConsent: (isAccepted: boolean) => void;
  readonly offersBody: () => { readonly offersConsent?: true };
  readonly drafts: readonly CompanionDraft[];
  readonly partyErrors: PartyErrors;
  readonly companionErrors: Readonly<Record<number, CompanionDraftErrors>>;
  readonly setParty: (party: PartyDraft) => void;
  readonly setDrafts: (drafts: readonly CompanionDraft[]) => void;
  // Quick fill from an earlier reservation: the next free place of the person's group (a child's age comes from the birth date when the party has none yet).
  readonly applyHistoryEntry: (entry: CompanionHistoryEntry) => void;
  readonly setCompanionErrors: (errors: Readonly<Record<number, CompanionDraftErrors>>) => void;
  readonly setPartyErrors: (errors: PartyErrors) => void;
  // Checks the party and every place; the errors stay in the state for the fields to show.
  readonly validate: (params: { readonly isCompany: boolean; readonly limits?: PartyLimits }) => boolean;
  readonly toBodies: (isCompany: boolean) => GuestCompanionBody[];
  readonly reset: () => void;
};

// Who comes and the optional details of each person besides the booker; the places follow the counts on their own.
export function usePartyCompanions(initial: PartyDraft): PartyCompanionsState {
  const [party, setPartyState] = useState<PartyDraft>(initial);
  const [welcome, setWelcomeState] = useState<WelcomeDraft>(EMPTY_WELCOME);
  const [welcomeErrors, setWelcomeErrors] = useState<WelcomeErrors>({});
  const [offersConsent, setOffersConsent] = useState(false);
  const [typed, setTyped] = useState<readonly CompanionDraft[]>([]);
  const [partyErrors, setPartyErrors] = useState<PartyErrors>({});
  const [companionErrors, setCompanionErrors] = useState<Readonly<Record<number, CompanionDraftErrors>>>({});
  const drafts = useMemo(() => buildSlotDrafts({ party, current: typed }), [party, typed]);

  function setParty(next: PartyDraft): void {
    setPartyState(next);
    setPartyErrors({});
  }

  function setDrafts(next: readonly CompanionDraft[]): void {
    // Places that are gone for now keep their text, so a mistaken click on "−" loses nothing.
    const keys = new Set(next.map((draft) => draft.key));
    setTyped([...typed.filter((draft) => !keys.has(draft.key)), ...next]);
    setCompanionErrors({});
  }

  function validate(params: { readonly isCompany: boolean; readonly limits?: PartyLimits }): boolean {
    const foundParty = validateParty({ party, translate: t, ...(params.limits === undefined ? {} : { limits: params.limits }) });
    const foundCompanions = validateDrafts({ drafts, isCompany: params.isCompany });
    const foundWelcome = validateWelcome(welcome, t);
    setPartyErrors(foundParty);
    setCompanionErrors(foundCompanions);
    setWelcomeErrors(foundWelcome);
    return Object.keys(foundParty).length === 0 && Object.keys(foundCompanions).length === 0 && Object.keys(foundWelcome).length === 0;
  }

  function applyHistoryEntry(entry: CompanionHistoryEntry): void {
    const fill = fillNextSlot({ drafts, entry, today: todayIso() });
    if (fill === undefined) return;
    setDrafts(fill.drafts);
    if (fill.childAge !== undefined && (party.ages[fill.childAge.slot] ?? '') === '') setParty(withAge({ party, index: fill.childAge.slot, age: String(fill.childAge.years) }));
  }

  function restoreDraftState(draft: PartyCompanionsDraft): void {
    setPartyState(draft.party);
    setWelcomeState(draft.welcome);
    setTyped(draft.typed);
  }

  function reset(): void {
    setTyped([]);
    setWelcomeState(EMPTY_WELCOME);
    setOffersConsent(false);
    setWelcomeErrors({});
    setPartyErrors({});
    setCompanionErrors({});
  }

  return {
    draftState: { party, welcome, typed }, restoreDraftState,
    party, welcome, welcomeErrors, setWelcome: (next) => { setWelcomeState(next); setWelcomeErrors({}); }, welcomeBody: () => toWelcomeBody(welcome), offersConsent, setOffersConsent, offersBody: () => (offersConsent ? { offersConsent: true } : {}), drafts, partyErrors, companionErrors, setParty, setDrafts, applyHistoryEntry, setCompanionErrors, setPartyErrors, validate, reset,
    toBodies: (isCompany) => toCompanionBodies({ drafts, isCompany }),
  };
}
