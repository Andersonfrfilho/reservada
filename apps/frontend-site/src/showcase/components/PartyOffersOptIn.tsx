// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { PartyCompanionsState } from '../../hooks/usePartyCompanions';
import { buildSuggestionDraft } from '../../lib/suggestionDraft';
import { OffersOptIn } from './OffersOptIn';

type PartyOffersOptInProps = {
  readonly idPrefix: string;
  readonly partyState: PartyCompanionsState;
  readonly kind: 'lodging' | 'event' | 'restaurant';
  readonly packageId: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly onUseCoupon?: (code: string) => void;
};

// The opt-in at the end of a booking form, wired to the form's party, welcome and companions (a table has no add-ons: it only shows coupons).
export function PartyOffersOptIn({ idPrefix, partyState, kind, packageId, checkIn, checkOut, onUseCoupon }: PartyOffersOptInProps): ReactNode {
  const { welcome } = partyState;
  const draft = buildSuggestionDraft({ kind, packageId, checkIn, checkOut, party: partyState.party, welcome, companions: partyState.drafts });
  return (
    <OffersOptIn idPrefix={idPrefix} isChecked={partyState.offersConsent} onChange={partyState.setOffersConsent} draft={draft} chosenAddonIds={welcome.addonIds}
      onAddAddon={(addonId) => partyState.setWelcome({ ...welcome, addonIds: [...welcome.addonIds, addonId] })} {...(onUseCoupon === undefined ? {} : { onUseCoupon })} />
  );
}
