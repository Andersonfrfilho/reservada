// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SiteValue } from '@/api/types';
import { Field } from '@/ui/Field';

const MAXIMUM_VALUES = 6;

type ValuesEditorProps = { value: SiteValue[] | undefined; onChange: (next: SiteValue[]) => void };

export function ValuesEditor({ value, onChange }: ValuesEditorProps): ReactNode {
  const values = value ?? [];
  function patchAt(index: number, change: Partial<SiteValue>): void {
    onChange(values.map((entry, position) => (position === index ? { ...entry, ...change } : entry)));
  }
  return (
    <section className="card">
      <h2>Valores</h2>
      <p className="muted">A seção “O que nos move” só aparece no site com pelo menos um valor.</p>
      {values.map((entry, index) => (
        <div className="form-grid" key={index}>
          <Field label="Ícone" hint="Ex.: leaf, handshake">{(props) => <input {...props} maxLength={30} value={entry.icon ?? ''} onChange={(event) => patchAt(index, { icon: event.target.value })} />}</Field>
          <Field label="Título">{(props) => <input {...props} maxLength={60} value={entry.title} onChange={(event) => patchAt(index, { title: event.target.value })} />}</Field>
          <div className="is-wide"><Field label="Texto">{(props) => <input {...props} maxLength={200} value={entry.text} onChange={(event) => patchAt(index, { text: event.target.value })} />}</Field></div>
          <button type="button" className="btn btn-ghost" onClick={() => onChange(values.filter((_, position) => position !== index))}>Remover valor</button>
        </div>
      ))}
      {values.length < MAXIMUM_VALUES ? <button type="button" className="btn btn-ghost" onClick={() => onChange([...values, { title: '', text: '' }])}>Adicionar valor</button> : null}
    </section>
  );
}
