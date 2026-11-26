// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Announcement } from '@/api/types';
import { SingleDatePicker } from '@/ui/dateRange/SingleDatePicker';
import { Field, Toggle } from '@/ui/Field';

type AnnouncementEditorProps = { value: Announcement; errors: Record<string, string>; onChange: (next: Announcement) => void };

export function AnnouncementEditor({ value, errors, onChange }: AnnouncementEditorProps): ReactNode {
  function patch(change: Partial<Announcement>): void {
    onChange({ ...value, ...change });
  }
  return (
    <section className="card" data-preview-field="announcement">
      <h2>Aviso do site</h2>
      <Toggle label="Aviso ligado" isChecked={value.isEnabled} onChange={(isEnabled) => patch({ isEnabled })} />
      <div className="form-grid">
        <div className="is-wide"><Field label="Título" error={errors.title}>{(props) => <input {...props} value={value.title} onChange={(event) => patch({ title: event.target.value })} />}</Field></div>
        <div className="is-wide"><Field label="Mensagem">{(props) => <textarea {...props} value={value.message} onChange={(event) => patch({ message: event.target.value })} />}</Field></div>
        <Field label="Desconto" hint="Ex.: 10% OFF">{(props) => <input {...props} value={value.discountText} onChange={(event) => patch({ discountText: event.target.value })} />}</Field>
        <span />
        <div className="is-wide"><Field label="Condições" hint="Deixe vazio para mostrar “Condições completas em breve”.">{(props) => <textarea {...props} value={value.conditions} onChange={(event) => patch({ conditions: event.target.value })} />}</Field></div>
        <Field label="Texto do botão">{(props) => <input {...props} value={value.buttonLabel} onChange={(event) => patch({ buttonLabel: event.target.value })} />}</Field>
        <Field label="Link do botão" error={errors.buttonUrl}>{(props) => <input {...props} type="url" placeholder="https://" value={value.buttonUrl} onChange={(event) => patch({ buttonUrl: event.target.value })} />}</Field>
        <Field label="Começa em">{(props) => <SingleDatePicker id={props.id} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} value={value.startsOn ?? ''} onChange={(startsOn) => patch({ startsOn: startsOn || null })} isPastAllowed placeholder="Sem data" />}</Field>
        <Field label="Termina em" error={errors.endsOn}>{(props) => <SingleDatePicker id={props.id} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} value={value.endsOn ?? ''} onChange={(endsOn) => patch({ endsOn: endsOn || null })} isPastAllowed placeholder="Sem data" />}</Field>
      </div>
    </section>
  );
}
