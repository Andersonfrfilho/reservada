// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation, GuestSuggestion } from '../../api/types';
import { RevealHeight } from '../../components/RevealHeight';
import { t } from '../../i18n/messages';
import { toWelcomeBody, welcomeFromBody } from '../../lib/welcome';
import { SuggestionCards } from './SuggestionCards';

type StaySuggestionsProps = { readonly stay: GuestReservation; readonly onChanged: () => void };

// In the guest area: only for a booking the guest opted in on, and only the offers the owner allowed. Adding an optional is one click (saves the welcome with the new id).
export function StaySuggestions({ stay, onChanged }: StaySuggestionsProps): ReactNode {
  const [suggestions, setSuggestions] = useState<readonly GuestSuggestion[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!stay.hasOffersConsent) return undefined;
    let isActive = true;
    publicApi.fetchReservationSuggestions(stay.code).then((found) => { if (isActive) setSuggestions(found); }).catch(() => { if (isActive) setSuggestions([]); });
    return () => { isActive = false; };
  }, [stay.code, stay.hasOffersConsent, reloadCount]);

  async function handleAdd(addonId: string): Promise<void> {
    setIsBusy(true);
    setError(undefined);
    try {
      const stored = await publicApi.fetchGuestWelcome(stay.code);
      const body = toWelcomeBody(welcomeFromBody(stored));
      await publicApi.saveGuestWelcome(stay.code, { ...body, addonIds: [...new Set([...body.addonIds, addonId])] });
      setReloadCount((count) => count + 1);
      onChanged();
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsBusy(false);
    }
  }

  if (!stay.hasOffersConsent || suggestions.length === 0) return null;
  return (
    <RevealHeight>
      <SuggestionCards title={t('offers.suggestions.title')} suggestions={suggestions} chosenAddonIds={[]} onAddAddon={(addonId) => void handleAdd(addonId)} isBusy={isBusy} />
      {error !== undefined && <p className="portal-note" role="alert">{error}</p>}
    </RevealHeight>
  );
}
