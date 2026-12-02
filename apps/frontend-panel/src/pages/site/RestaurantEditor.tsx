// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { RestaurantPresentation } from '@/api/types';
import { TranslationsField } from '@/translations/TranslationsField';
import { Field, Toggle } from '@/ui/Field';

export const EMPTY_RESTAURANT: RestaurantPresentation = { title: '', headline: '', summary: '', hours: [], highlights: [], amenities: [], openToVisitors: false };

type RestaurantEditorProps = { value: RestaurantPresentation | undefined; onChange: (next: RestaurantPresentation) => void };

function toLines(value: string): string[] {
  return value.split('\n').map((line) => line.trim()).filter(Boolean);
}

export function RestaurantEditor({ value, onChange }: RestaurantEditorProps): ReactNode {
  const restaurant = value ?? EMPTY_RESTAURANT;
  function patch(change: Partial<RestaurantPresentation>): void {
    onChange({ ...restaurant, ...change });
  }
  return (
    <section className="card" data-preview-field="restaurant">
      <h2>Restaurante</h2>
      <p className="muted">Cada campo só aparece no site quando preenchido.</p>
      <div className="form-grid">
        <Field label="Título">{(props) => <input {...props} maxLength={80} value={restaurant.title} onChange={(event) => patch({ title: event.target.value })} />}</Field>
        <TranslationsField entityType="site" entityKey="site" path="restaurant.title" label="Título do restaurante" />
        <Field label="Título da seção na página inicial">{(props) => <input {...props} maxLength={120} value={restaurant.headline} onChange={(event) => patch({ headline: event.target.value })} />}</Field>
        <div className="is-wide"><Field label="Resumo">{(props) => <textarea {...props} maxLength={400} value={restaurant.summary} onChange={(event) => patch({ summary: event.target.value })} />}</Field></div>
        <TranslationsField entityType="site" entityKey="site" path="restaurant.summary" label="Resumo do restaurante" />
        <Field label="Horários" hint="Um por linha. Ex.: Almoço de terça a domingo, 11h às 15h.">{(props) => <textarea {...props} defaultValue={restaurant.hours.join('\n')} onBlur={(event) => patch({ hours: toLines(event.target.value) })} />}</Field>
        <Field label="Destaques" hint="Um por linha, curtos. Aparecem sob o título; os 3 primeiros também na lateral da página do restaurante, na ordem em que estão aqui.">{(props) => <textarea {...props} defaultValue={restaurant.highlights.join('\n')} onBlur={(event) => patch({ highlights: toLines(event.target.value) })} />}</Field>
        <Field label="Comodidades" hint="Uma por linha.">{(props) => <textarea {...props} defaultValue={restaurant.amenities.join('\n')} onBlur={(event) => patch({ amenities: toLines(event.target.value) })} />}</Field>
      </div>
      <Toggle label="Aberto a visitantes" isChecked={restaurant.openToVisitors} onChange={(openToVisitors) => patch({ openToVisitors })} />
    </section>
  );
}
