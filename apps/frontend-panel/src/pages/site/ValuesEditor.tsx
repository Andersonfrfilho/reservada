// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SiteValue } from '@/api/types';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { IconPicker } from '@/ui/IconPicker';

const MAXIMUM_VALUES = 6;

type ValuesEditorProps = { value: SiteValue[] | undefined; onChange: (next: SiteValue[]) => void };

export function ValuesEditor({ value, onChange }: ValuesEditorProps): ReactNode {
  const values = value ?? [];
  function patchAt(index: number, change: Partial<SiteValue>): void {
    onChange(values.map((entry, position) => (position === index ? { ...entry, ...change } : entry)));
  }
  return (
    <section className="card" data-preview-field="values">
      <h2>Valores</h2>
      <p className="muted">Aparecem no fim da página “Nossa história” quando ela está ligada (senão, na página inicial). Só com pelo menos um valor.</p>
      <div className="item-list">
        {values.map((entry, index) => (
          <div className="item-row item-row-value" key={index}>
            <Field label="Ícone">{(props) => <IconPicker id={props.id} label={`Ícone do valor ${index + 1}`} value={entry.icon ?? ''} describedBy={props['aria-describedby']} onChange={(icon) => patchAt(index, { icon })} />}</Field>
            <Field label="Título">{(props) => <input {...props} maxLength={60} value={entry.title} onChange={(event) => patchAt(index, { title: event.target.value })} />}</Field>
            <div className="item-wide"><Field label="Texto">{(props) => <input {...props} maxLength={200} value={entry.text} onChange={(event) => patchAt(index, { text: event.target.value })} />}</Field></div>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover valor ${index + 1}`} onClick={() => onChange(values.filter((_, position) => position !== index))}><Icon name="trash" />Remover</button>
          </div>
        ))}
      </div>
      {values.length < MAXIMUM_VALUES ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange([...values, { title: '', text: '' }])}><Icon name="plus" />Adicionar valor</button> : null}
    </section>
  );
}
