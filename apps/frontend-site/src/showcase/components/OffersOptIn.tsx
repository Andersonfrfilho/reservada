// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestSuggestion, SuggestionPreviewBody } from '../../api/types';
import { SuggestionCards } from './SuggestionCards';

import '../../styles/offers.css';

type OffersOptInProps = {
  readonly idPrefix: string;
  readonly isChecked: boolean;
  readonly onChange: (isChecked: boolean) => void;
  // What the form has so far; undefined until the arrival day is known.
  readonly draft: Omit<SuggestionPreviewBody, 'acceptsOffers'> | undefined;
  readonly chosenAddonIds?: readonly string[];
  readonly onAddAddon?: (addonId: string) => void;
  readonly onUseCoupon?: (code: string) => void;
};

const DEBOUNCE_MILLISECONDS = 600;

// Separate, unticked consent to personalised offers. Only after it is ticked does the form's draft go to the server to be matched (nothing is stored there).
export function OffersOptIn({ idPrefix, isChecked, onChange, draft, chosenAddonIds = [], onAddAddon, onUseCoupon }: OffersOptInProps): ReactNode {
  const [suggestions, setSuggestions] = useState<readonly GuestSuggestion[]>([]);
  const draftKey = JSON.stringify(draft ?? null);

  useEffect(() => {
    if (!isChecked || draft === undefined) {
      setSuggestions([]);
      return undefined;
    }
    let isActive = true;
    const timer = window.setTimeout(() => {
      publicApi.previewSuggestions({ ...draft, acceptsOffers: true })
        .then((found) => { if (isActive) setSuggestions(found); })
        .catch(() => { if (isActive) setSuggestions([]); });
    }, DEBOUNCE_MILLISECONDS);
    return () => { isActive = false; window.clearTimeout(timer); };
  }, [isChecked, draftKey]);

  return (
    <section className="offers-optin" aria-labelledby={`${idPrefix}OffersTitle`}>
      <div className="form-field consent-field">
        <label htmlFor={`${idPrefix}OffersConsent`}>
          <input id={`${idPrefix}OffersConsent`} type="checkbox" checked={isChecked} onChange={(event) => onChange(event.target.checked)} />
          <span id={`${idPrefix}OffersTitle`}>Quero receber ofertas personalizadas</span>
        </label>
        <small className="field-hint">Opcional — usamos os dados que você informou (como idade e ocasião) só para sugerir opcionais e ofertas que combinam com você. Você pode desfazer quando quiser, no seu perfil.</small>
      </div>
      {isChecked && suggestions.length > 0 && (
        <SuggestionCards title="Pensamos em você" suggestions={suggestions} chosenAddonIds={chosenAddonIds} {...(onAddAddon === undefined ? {} : { onAddAddon })} {...(onUseCoupon === undefined ? {} : { onUseCoupon })} />
      )}
    </section>
  );
}
