// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { AmenityIcon, PackageContent } from '@/api/packageRulesApi';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { IconPicker } from '@/ui/IconPicker';

const MAXIMUM_AMENITIES = 40;
const MAXIMUM_HIGHLIGHTS = 6;
const MAXIMUM_INCLUSIONS = 40;
const MAXIMUM_NOTES = 10;

type ContentSectionProps = { readonly content: PackageContent; readonly onChange: (content: PackageContent) => void };

function replaceAt<TItem>(items: readonly TItem[], index: number, item: TItem): TItem[] {
  return items.map((entry, position) => (position === index ? item : entry));
}

function removeAt<TItem>(items: readonly TItem[], index: number): TItem[] {
  return items.filter((_entry, position) => position !== index);
}

export function ContentSection({ content, onChange }: ContentSectionProps): ReactNode {
  return (
    <section className="card rules-card" aria-labelledby="rules-content-title">
      <h2 id="rules-content-title">O que mostrar no site e no robô</h2>
      <Field label="Etiqueta do cartão" hint="Texto pequeno acima do título (ex.: o nome do espaço). Vazio mostra a categoria (Hospedagem, Evento).">
        {(props) => <input {...props} maxLength={40} value={content.tagLabel} onChange={(event) => onChange({ ...content, tagLabel: event.target.value })} />}
      </Field>
      <h3 className="rules-subtitle">Comodidades</h3>
      <div className="item-list">
        {content.amenities.map((amenity, index) => (
          <div className="item-row rules-amenity" key={index}>
            <Field label="Ícone">{(props) => <IconPicker id={props.id} label={`Ícone da comodidade ${index + 1}`} value={amenity.icon} describedBy={props['aria-describedby']} onChange={(icon) => onChange({ ...content, amenities: replaceAt(content.amenities, index, { ...amenity, icon: icon as AmenityIcon }) })} />}</Field>
            <Field label="Comodidade">{(props) => <input {...props} maxLength={120} value={amenity.label} onChange={(event) => onChange({ ...content, amenities: replaceAt(content.amenities, index, { ...amenity, label: event.target.value }) })} />}</Field>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover comodidade ${index + 1}`} onClick={() => onChange({ ...content, amenities: removeAt(content.amenities, index) })}><Icon name="trash" />Remover</button>
          </div>
        ))}
      </div>
      {content.amenities.length < MAXIMUM_AMENITIES ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...content, amenities: [...content.amenities, { icon: 'check-circle', label: '' }] })}><Icon name="plus" />Adicionar comodidade</button> : null}

      <h3 className="rules-subtitle">Destaques do cartão</h3>
      <p className="muted">Os itens que aparecem como etiquetas no cartão do pacote. Vazio: as três primeiras comodidades.</p>
      <div className="item-list">
        {content.highlights.map((highlight, index) => (
          <div className="item-row rules-amenity" key={index}>
            <Field label="Ícone">{(props) => <IconPicker id={props.id} label={`Ícone do destaque ${index + 1}`} value={highlight.icon} describedBy={props['aria-describedby']} onChange={(icon) => onChange({ ...content, highlights: replaceAt(content.highlights, index, { ...highlight, icon: icon as AmenityIcon }) })} />}</Field>
            <Field label="Destaque">{(props) => <input {...props} maxLength={120} value={highlight.label} onChange={(event) => onChange({ ...content, highlights: replaceAt(content.highlights, index, { ...highlight, label: event.target.value }) })} />}</Field>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover destaque ${index + 1}`} onClick={() => onChange({ ...content, highlights: removeAt(content.highlights, index) })}><Icon name="trash" />Remover</button>
          </div>
        ))}
      </div>
      {content.highlights.length < MAXIMUM_HIGHLIGHTS ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...content, highlights: [...content.highlights, { icon: 'check-circle', label: '' }] })}><Icon name="plus" />Adicionar destaque</button> : null}

      <h3 className="rules-subtitle">Incluso</h3>
      <div className="item-list">
        {content.inclusions.map((inclusion, index) => (
          <div className="item-row rules-inclusion" key={index}>
            <Field label={`Item ${index + 1}`}>{(props) => <input {...props} maxLength={400} value={inclusion} onChange={(event) => onChange({ ...content, inclusions: replaceAt(content.inclusions, index, event.target.value) })} />}</Field>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover item ${index + 1}`} onClick={() => onChange({ ...content, inclusions: removeAt(content.inclusions, index) })}><Icon name="trash" />Remover</button>
          </div>
        ))}
      </div>
      {content.inclusions.length < MAXIMUM_INCLUSIONS ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...content, inclusions: [...content.inclusions, ''] })}><Icon name="plus" />Adicionar item</button> : null}

      <h3 className="rules-subtitle">Notas importantes</h3>
      <div className="item-list">
        {content.notes.map((note, index) => (
          <div className="item-row rules-note" key={index}>
            <Field label="Título" hint="Opcional">{(props) => <input {...props} maxLength={80} value={note.title} onChange={(event) => onChange({ ...content, notes: replaceAt(content.notes, index, { ...note, title: event.target.value }) })} />}</Field>
            <div className="item-wide"><Field label="Texto">{(props) => <textarea {...props} rows={3} maxLength={1000} value={note.text} onChange={(event) => onChange({ ...content, notes: replaceAt(content.notes, index, { ...note, text: event.target.value }) })} />}</Field></div>
            <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover nota ${index + 1}`} onClick={() => onChange({ ...content, notes: removeAt(content.notes, index) })}><Icon name="trash" />Remover</button>
          </div>
        ))}
      </div>
      {content.notes.length < MAXIMUM_NOTES ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...content, notes: [...content.notes, { title: '', text: '' }] })}><Icon name="plus" />Adicionar nota</button> : null}
    </section>
  );
}
