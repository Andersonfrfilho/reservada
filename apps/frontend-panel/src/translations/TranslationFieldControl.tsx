// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { Tooltip } from '@/ui/Tooltip';
import { useToast } from '@/ui/Toast';

import { TranslationLocaleInput } from './TranslationLocaleInput';
import { saveEntityTranslation, type TranslationEntity, type TranslationField, type TranslationLocale, type TranslationValue } from './translationsApi';
import { replaceTranslationEntity } from './translationsStore';
import { buildLocaleFields, isFilledValue, TRANSLATION_LOCALES } from './translationsStatus';

import './translations.css';

type TranslationFieldControlProps = { readonly entity: TranslationEntity; readonly field: TranslationField; readonly label?: string };

function savedValue(field: TranslationField, locale: TranslationLocale): TranslationValue {
  return field.translations[locale] ?? (field.kind === 'list' ? [] : '');
}

// Tabs EN / ES / 中文 for one field: each tab keeps its own draft, shows a dot when saved, and saves that language alone.
export function TranslationFieldControl({ entity, field, label }: TranslationFieldControlProps): ReactNode {
  const toast = useToast();
  const baseId = useId();
  const tabRefs = useRef<Partial<Record<TranslationLocale, HTMLButtonElement | null>>>({});
  const [activeLocale, setActiveLocale] = useState<TranslationLocale>('en');
  const [drafts, setDrafts] = useState<Partial<Record<TranslationLocale, TranslationValue>>>({});
  const [savingLocale, setSavingLocale] = useState<TranslationLocale | undefined>(undefined);
  const active = TRANSLATION_LOCALES.find((locale) => locale.id === activeLocale) ?? TRANSLATION_LOCALES[0]!;
  const draft = drafts[activeLocale];
  const isDirty = draft !== undefined;
  const fieldLabel = label ?? field.label;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = TRANSLATION_LOCALES[(index + step + TRANSLATION_LOCALES.length) % TRANSLATION_LOCALES.length]!;
    setActiveLocale(next.id);
    tabRefs.current[next.id]?.focus();
  }

  async function handleSave(): Promise<void> {
    if (draft === undefined) return;
    setSavingLocale(activeLocale);
    try {
      const updated = await saveEntityTranslation({ entityType: entity.entityType, entityKey: entity.entityKey, locale: activeLocale, fields: buildLocaleFields(entity, activeLocale, { path: field.path, value: draft }) });
      replaceTranslationEntity(updated);
      setDrafts((current) => ({ ...current, [activeLocale]: undefined }));
      toast.success(`Tradução em ${active.name.toLowerCase()} salva.`);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setSavingLocale(undefined);
    }
  }

  return (
    <div className="tr-control">
      <div className="tr-tabs" role="tablist" aria-label={`Idiomas de ${fieldLabel}`}>
        {TRANSLATION_LOCALES.map((locale, index) => {
          const isFilled = isFilledValue(field.translations[locale.id]);
          const isDraftOpen = drafts[locale.id] !== undefined;
          return (
            <Tooltip key={locale.id} text={`${locale.name}: ${isFilled ? 'traduzido' : 'faltando'}`}>
              <button type="button" role="tab" id={`${baseId}-tab-${locale.id}`} ref={(node) => { tabRefs.current[locale.id] = node; }} className="tr-tab" aria-selected={activeLocale === locale.id}
                aria-controls={`${baseId}-panel`} tabIndex={activeLocale === locale.id ? 0 : -1} onClick={() => setActiveLocale(locale.id)} onKeyDown={(event) => handleKeyDown(event, index)}>
                {locale.label}
                <span className={isFilled ? 'tr-dot is-filled' : 'tr-dot'} aria-hidden="true" />
                <span className="visually-hidden">{isFilled ? ', traduzido' : ', faltando'}{isDraftOpen ? ', com alteração não salva' : ''}</span>
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${activeLocale}`} className="tr-panel">
        <TranslationLocaleInput key={activeLocale} id={`${baseId}-${activeLocale}`} label={`${fieldLabel} (${active.name})`} field={field} value={draft ?? savedValue(field, activeLocale)}
          onChange={(value) => setDrafts((current) => ({ ...current, [activeLocale]: value }))} />
        <div className="tr-actions">
          <button type="button" className="btn btn-primary btn-small" disabled={!isDirty || savingLocale !== undefined} aria-busy={savingLocale === activeLocale} onClick={() => void handleSave()}>
            {savingLocale === activeLocale ? 'Salvando…' : `Salvar ${active.label}`}
          </button>
          {isDirty ? <button type="button" className="btn btn-secondary btn-small" disabled={savingLocale !== undefined} onClick={() => setDrafts((current) => ({ ...current, [activeLocale]: undefined }))}>Descartar</button> : null}
          {isDirty ? <span className="muted tr-unsaved">Alteração não salva</span> : null}
        </div>
      </div>
    </div>
  );
}
