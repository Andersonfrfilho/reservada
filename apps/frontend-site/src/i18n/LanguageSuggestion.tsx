// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { suggestTranslatedLocale, type TranslatedSiteLocale } from '../../../api/src/shared/i18n/siteLocales';
import { Icon } from '../showcase/components/Icon';
import '../styles/language-switcher.css';
import { CURRENT_LOCALE } from './currentLocale';
import { readStoredLocale, storeLocale, switchLocale } from './localeChoice';
import { translateIn } from './messages';

function pickSuggestion(): TranslatedSiteLocale | undefined {
  if (readStoredLocale() !== undefined || typeof navigator === 'undefined') return undefined;
  const suggestion = suggestTranslatedLocale(navigator.languages ?? [navigator.language]);
  return suggestion === CURRENT_LOCALE ? undefined : suggestion;
}

// First visit only, never a redirect: a small card offering the browser's language, written in that language. Dismissing remembers the current one.
export function LanguageSuggestion(): ReactNode {
  const [suggestion, setSuggestion] = useState(pickSuggestion);
  if (suggestion === undefined) return null;

  function handleDismiss(): void {
    storeLocale(CURRENT_LOCALE);
    setSuggestion(undefined);
  }

  return (
    <aside className="language-suggestion" lang={suggestion} aria-label={translateIn({ locale: suggestion, key: 'i18n.suggestion.label' })}>
      <Icon name="globe" />
      <button type="button" className="language-suggestion-accept" onClick={() => switchLocale(suggestion)}>{translateIn({ locale: suggestion, key: 'i18n.suggestion.accept' })}</button>
      <button type="button" className="icon-button language-suggestion-dismiss" aria-label={translateIn({ locale: suggestion, key: 'i18n.suggestion.dismiss' })} onClick={handleDismiss}><Icon name="x" /></button>
    </aside>
  );
}
