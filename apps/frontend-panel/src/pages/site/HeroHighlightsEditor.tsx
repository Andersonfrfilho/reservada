// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { HeroHighlight } from '@/api/types';
import { Field } from '@/ui/Field';

const MAXIMUM_HERO_HIGHLIGHTS = 6;

type HeroHighlightsEditorProps = { value: HeroHighlight[] | undefined; onChange: (next: HeroHighlight[]) => void };

export function HeroHighlightsEditor({ value, onChange }: HeroHighlightsEditorProps): ReactNode {
  const highlights = value ?? [];
  function patchAt(index: number, change: Partial<HeroHighlight>): void {
    onChange(highlights.map((entry, position) => (position === index ? { ...entry, ...change } : entry)));
  }
  return (
    <section className="card">
      <h2>Destaques da abertura</h2>
      <p className="muted">Itens curtos sob o título da página inicial; só aparecem quando há pelo menos um.</p>
      {highlights.map((entry, index) => (
        <div className="form-grid" key={index}>
          <Field label="Ícone" hint="Ex.: coffee, sun, flame">{(props) => <input {...props} maxLength={30} value={entry.icon ?? ''} onChange={(event) => patchAt(index, { icon: event.target.value })} />}</Field>
          <Field label="Texto">{(props) => <input {...props} maxLength={60} value={entry.label} onChange={(event) => patchAt(index, { label: event.target.value })} />}</Field>
          <button type="button" className="btn btn-ghost" onClick={() => onChange(highlights.filter((_, position) => position !== index))}>Remover destaque</button>
        </div>
      ))}
      {highlights.length < MAXIMUM_HERO_HIGHLIGHTS ? <button type="button" className="btn btn-ghost" onClick={() => onChange([...highlights, { label: '' }])}>Adicionar destaque</button> : null}
    </section>
  );
}
