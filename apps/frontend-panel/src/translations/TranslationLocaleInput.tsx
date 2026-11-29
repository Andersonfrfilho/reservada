// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ContentProvider, MarkdownEditor } from '@adatechnology/content-ui';
import type { ReactNode } from 'react';

import type { TranslationField, TranslationValue } from './translationsApi';

import '@adatechnology/content-ui/styles.css';

type TranslationLocaleInputProps = {
  readonly id: string;
  readonly label: string;
  readonly field: TranslationField;
  readonly value: TranslationValue;
  readonly onChange: (value: TranslationValue) => void;
};

function padList(value: TranslationValue, size: number): string[] {
  const items = typeof value === 'string' ? [value] : value;
  return Array.from({ length: size }, (_, index) => items[index] ?? '');
}

// The input that fits the field kind: one line, a textarea, the house markdown editor, or one row per list item.
export function TranslationLocaleInput({ id, label, field, value, onChange }: TranslationLocaleInputProps): ReactNode {
  const text = typeof value === 'string' ? value : '';
  if (field.kind === 'list') {
    const source = typeof field.source === 'string' ? [field.source] : field.source;
    const items = padList(value, source.length);
    return (
      <div className="tr-list">
        {items.map((item, index) => (
          <div className="field" key={index}>
            <label htmlFor={`${id}-${index}`}>{`${label} · item ${index + 1}`}</label>
            <input id={`${id}-${index}`} maxLength={400} value={item} placeholder={source[index] ?? ''} onChange={(event) => onChange(items.map((current, position) => (position === index ? event.target.value : current)))} />
          </div>
        ))}
      </div>
    );
  }
  if (field.kind === 'markdown') {
    return (
      <div className="field">
        <span className="field-label" id={`${id}-label`}>{label}</span>
        <ContentProvider><MarkdownEditor value={text} onChange={onChange} labelledBy={`${id}-label`} /></ContentProvider>
      </div>
    );
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {field.kind === 'longText'
        ? <textarea id={id} rows={4} maxLength={60000} value={text} onChange={(event) => onChange(event.target.value)} />
        : <input id={id} maxLength={400} value={text} onChange={(event) => onChange(event.target.value)} />}
    </div>
  );
}
