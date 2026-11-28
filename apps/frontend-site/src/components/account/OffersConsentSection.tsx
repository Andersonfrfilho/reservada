// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestMe } from '../../api/types';
import { useGuest } from '../../context/GuestContext';
import { Icon } from '../../showcase/components/Icon';

import '../../styles/offers.css';

// Profile: the personalised-offers consent, revocable at any time (revoking hides the suggestions on every booking; nothing else changes).
export function OffersConsentSection({ guest }: { readonly guest: GuestMe }): ReactNode {
  const { refresh } = useGuest();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  async function handleChange(isAccepted: boolean): Promise<void> {
    setIsSaving(true);
    setError(undefined);
    try {
      await publicApi.setOffersConsent(isAccepted);
      await refresh();
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="offers-card" aria-labelledby="offersConsentTitle">
      <h3 id="offersConsentTitle"><Icon name="sparkles" />Ofertas personalizadas</h3>
      <div className="form-field consent-field">
        <label htmlFor="profileOffersConsent">
          <input id="profileOffersConsent" type="checkbox" checked={guest.offersConsent} disabled={isSaving} onChange={(event) => void handleChange(event.target.checked)} />
          <span>Quero receber ofertas personalizadas</span>
        </label>
        <small className="field-hint">Usamos os dados opcionais que você informou para sugerir opcionais e ofertas. Desmarque quando quiser: as sugestões deixam de aparecer.</small>
      </div>
      {error !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{error}</span></p>}
    </section>
  );
}
