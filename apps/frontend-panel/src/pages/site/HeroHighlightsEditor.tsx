// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { HeroHighlight } from '@/api/types';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { IconPicker } from '@/ui/IconPicker';

const MAXIMUM_HERO_HIGHLIGHTS = 6;

type HeroHighlightsEditorProps = { value: HeroHighlight[] | undefined; onChange: (next: HeroHighlight[]) => void };

export function HeroHighlightsEditor({ value, onChange }: HeroHighlightsEditorProps): ReactNode {
  const highlights = value ?? [];
  function patchAt(index: number, change: Partial<HeroHighlight>): void {
    onChange(highlights.map((entry, position) => (position === index ? { ...entry, ...change } : entry)));
  }
  return (
    <section className="card" data-preview-field="heroHighlights">
      <h2>Destaques da abertura</h2>
      <p className="muted">Itens curtos sob o título da página inicial.</p>
      <div className="item-list">
        {highlights.map((entry, index) => (
          <div className="item-row item-row-highlight" key={index}>
            <Field label="Ícone">{(props) => <IconPicker id={props.id} label={`Ícone do destaque ${index + 1}`} value={entry.icon ?? ''} describedBy={props['aria-describedby']} onChange={(icon) => patchAt(index, { icon })} />}</Field>
            <Field label="Texto">{(props) => <input {...props} maxLength={60} value={entry.label} onChange={(event) => patchAt(index, { label: event.target.value })} />}</Field>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover destaque ${index + 1}`} onClick={() => onChange(highlights.filter((_, position) => position !== index))}><Icon name="trash" />Remover</button>
          </div>
        ))}
      </div>
      {highlights.length < MAXIMUM_HERO_HIGHLIGHTS ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange([...highlights, { label: '' }])}><Icon name="plus" />Adicionar destaque</button> : null}
    </section>
  );
}
