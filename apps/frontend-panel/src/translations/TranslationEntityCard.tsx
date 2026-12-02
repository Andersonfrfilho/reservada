// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, useState, type ReactNode } from 'react';

import { Chip } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { Tooltip } from '@/ui/Tooltip';

import { TranslationFieldControl } from './TranslationFieldControl';
import type { TranslationEntity, TranslationValue } from './translationsApi';
import { completenessTone, describeLanguageCount } from './translationsStatus';

import './translations.css';

const SOURCE_PREVIEW_LENGTH = 140;

function sourceText(value: TranslationValue): string {
  return typeof value === 'string' ? value : value.join(' · ');
}

function SourceText({ value }: { readonly value: TranslationValue }): ReactNode {
  const full = sourceText(value);
  if (full.length <= SOURCE_PREVIEW_LENGTH) return <p className="tr-source">{full}</p>;
  return <Tooltip text={full.slice(0, 600)}><p className="tr-source is-truncated" tabIndex={0}>{full}</p></Tooltip>;
}

type TranslationEntityCardProps = { readonly entity: TranslationEntity; readonly isAutoTranslateAvailable: boolean; readonly isAutoTranslating: boolean; readonly onAutoTranslate: (entity: TranslationEntity) => void };

export function TranslationEntityCard({ entity, isAutoTranslateAvailable, isAutoTranslating, onAutoTranslate }: TranslationEntityCardProps): ReactNode {
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <li className={isOpen ? 'tr-entity is-open' : 'tr-entity'}>
      <h3 className="tr-entity-heading">
        <button type="button" className="tr-entity-trigger" aria-expanded={isOpen} aria-controls={panelId} onClick={() => setIsOpen(!isOpen)}>
          <span className="tr-entity-title">{entity.title}</span>
          <Chip tone={completenessTone(entity.completeLocaleCount)}>{describeLanguageCount(entity.completeLocaleCount)}</Chip>
          <Icon name="chevron-down" />
        </button>
      </h3>
      {isOpen ? (
        <div id={panelId} className="tr-entity-body">
          {isAutoTranslateAvailable ? (
            <div className="tr-entity-tools">
              <button type="button" className="btn btn-secondary btn-small" disabled={isAutoTranslating} aria-busy={isAutoTranslating} onClick={() => onAutoTranslate(entity)}>
                <Icon name="sparkles" />{isAutoTranslating ? 'Traduzindo…' : 'Traduzir automaticamente'}
              </button>
              <span className="muted">Preenche só o que está vazio; o que você já escreveu não muda.</span>
            </div>
          ) : null}
          {entity.fields.length === 0 ? <p className="muted">Nada para traduzir aqui ainda: preencha o texto em português primeiro.</p> : null}
          {entity.fields.map((field) => (
            <section className="tr-field" key={field.path} aria-label={field.label}>
              <h4>{field.label}</h4>
              <SourceText value={field.source} />
              <TranslationFieldControl entity={entity} field={field} />
            </section>
          ))}
        </div>
      ) : null}
    </li>
  );
}
