// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, useState, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';

import { TranslationFieldControl } from './TranslationFieldControl';
import type { TranslationEntityType } from './translationsApi';
import { countFilledFields, TOTAL_LANGUAGE_COUNT, TRANSLATION_LOCALES } from './translationsStatus';
import { useTranslations } from './translationsStore';

import './translations.css';

type TranslationsFieldProps = { readonly entityType: TranslationEntityType; readonly entityKey: string; readonly path: string; readonly label: string };

// "Traduções · 3 de 4" disclosure to put under a field in any editor; loads and saves through the same API as the Traduções page.
// Renders nothing while the Portuguese text is empty (the API only lists fields that have a source).
export function TranslationsField({ entityType, entityKey, path, label }: TranslationsFieldProps): ReactNode {
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const { editor, error } = useTranslations();
  if (error !== undefined && editor === undefined) return null;
  const entity = editor?.entities.find((candidate) => candidate.entityType === entityType && candidate.entityKey === entityKey);
  const field = entity?.fields.find((candidate) => candidate.path === path);
  if (entity === undefined || field === undefined) return null;
  const filledLocales = 1 + TRANSLATION_LOCALES.filter((locale) => countFilledFields([field], locale.id) === 1).length;
  return (
    <div className="tr-embedded">
      <button type="button" className="tr-disclosure" aria-expanded={isOpen} aria-controls={panelId} onClick={() => setIsOpen(!isOpen)}>
        <Icon name="globe" />
        <span>Traduções · {filledLocales} de {TOTAL_LANGUAGE_COUNT}</span>
        <Icon name="chevron-down" />
      </button>
      {isOpen ? <div id={panelId} className="tr-embedded-panel"><TranslationFieldControl entity={entity} field={field} label={label} /></div> : null}
    </div>
  );
}
