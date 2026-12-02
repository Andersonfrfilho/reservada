// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { EventSpacePresentation } from '@/api/types';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { IconPicker } from '@/ui/IconPicker';

const MAXIMUM_SPACES = 4;
const MAXIMUM_HIGHLIGHTS = 8;

type EventSpaceEditorProps = { value: EventSpacePresentation | undefined; onChange: (next: EventSpacePresentation) => void };

function replaceAt<TItem>(items: readonly TItem[], index: number, item: TItem): TItem[] {
  return items.map((entry, position) => (position === index ? item : entry));
}

// The events section of the landing: header, spaces, highlight bullets, the visit button and the packages heading. Empty fields fall back to short generic texts.
export function EventSpaceEditor({ value, onChange }: EventSpaceEditorProps): ReactNode {
  const space: EventSpacePresentation = value ?? { hours: '' };
  const spaces = space.spaces ?? [];
  const highlights = space.highlights ?? [];
  const patch = (change: Partial<EventSpacePresentation>): void => onChange({ ...space, ...change });
  return (
    <section className="card" data-preview-field="eventSpace">
      <h2>Seção de eventos</h2>
      <p className="muted">Cabeçalho, espaços e destaques da seção de eventos do site. Os pacotes de evento aparecem todos logo abaixo.</p>
      <div className="form-grid">
        <Field label="Chamada (em destaque)" hint="Ex.: Casamentos e eventos.">{(props) => <input {...props} maxLength={60} value={space.eyebrow ?? ''} onChange={(event) => patch({ eyebrow: event.target.value })} />}</Field>
        <Field label="Título">{(props) => <input {...props} maxLength={120} value={space.title ?? ''} onChange={(event) => patch({ title: event.target.value })} />}</Field>
        <div className="is-wide"><Field label="Subtítulo">{(props) => <textarea {...props} rows={2} maxLength={400} value={space.subtitle ?? ''} onChange={(event) => patch({ subtitle: event.target.value })} />}</Field></div>
        <Field label="Título dos pacotes" hint="Ex.: Formatos de locação. Vazio mostra &quot;Pacotes de evento&quot;.">{(props) => <input {...props} maxLength={80} value={space.packagesTitle ?? ''} onChange={(event) => patch({ packagesTitle: event.target.value })} />}</Field>
      </div>
      <h3 className="rules-subtitle">Espaços (até {MAXIMUM_SPACES}, em colunas)</h3>
      <div className="item-list">
        {spaces.map((entry, index) => (
          <div className="item-row" key={index}>
            <Field label="Nome">{(props) => <input {...props} maxLength={80} value={entry.name} onChange={(event) => patch({ spaces: replaceAt(spaces, index, { ...entry, name: event.target.value }) })} />}</Field>
            <Field label="Descrição">{(props) => <input {...props} maxLength={400} value={entry.description} onChange={(event) => patch({ spaces: replaceAt(spaces, index, { ...entry, description: event.target.value }) })} />}</Field>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover espaço ${index + 1}`} onClick={() => patch({ spaces: spaces.filter((_, position) => position !== index) })}><Icon name="trash" /></button>
          </div>
        ))}
      </div>
      {spaces.length < MAXIMUM_SPACES ? <button type="button" className="btn btn-secondary btn-small" onClick={() => patch({ spaces: [...spaces, { name: '', description: '' }] })}><Icon name="plus" />Adicionar espaço</button> : null}
      <h3 className="rules-subtitle">Destaques</h3>
      <div className="item-list">
        {highlights.map((entry, index) => (
          <div className="item-row item-row-highlight" key={index}>
            <Field label="Ícone">{(props) => <IconPicker id={props.id} label={`Ícone do destaque ${index + 1}`} value={entry.icon ?? ''} describedBy={props['aria-describedby']} onChange={(icon) => patch({ highlights: replaceAt(highlights, index, { ...entry, icon }) })} />}</Field>
            <Field label="Texto">{(props) => <input {...props} maxLength={80} value={entry.label} onChange={(event) => patch({ highlights: replaceAt(highlights, index, { ...entry, label: event.target.value }) })} />}</Field>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover destaque ${index + 1}`} onClick={() => patch({ highlights: highlights.filter((_, position) => position !== index) })}><Icon name="trash" /></button>
          </div>
        ))}
      </div>
      {highlights.length < MAXIMUM_HIGHLIGHTS ? <button type="button" className="btn btn-secondary btn-small" onClick={() => patch({ highlights: [...highlights, { label: '' }] })}><Icon name="plus" />Adicionar destaque</button> : null}
      <h3 className="rules-subtitle">Botão principal</h3>
      <Toggle label="Pedido de visita (Conheça a disponibilidade)" isChecked={space.isVisitRequestEnabled ?? true} onChange={(isVisitRequestEnabled) => patch({ isVisitRequestEnabled })} />
      <div className="form-grid">
        <Field label="Texto do botão" hint="Vazio mostra &quot;Conheça a disponibilidade&quot;.">{(props) => <input {...props} maxLength={60} value={space.ctaLabel ?? ''} onChange={(event) => patch({ ctaLabel: event.target.value })} />}</Field>
        <div className="is-wide"><Field label="Texto de apoio abaixo do botão">{(props) => <input {...props} maxLength={240} value={space.ctaHelp ?? ''} onChange={(event) => patch({ ctaHelp: event.target.value })} />}</Field></div>
      </div>
    </section>
  );
}
