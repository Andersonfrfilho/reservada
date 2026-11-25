// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Announcement } from '@/api/types';
import { Field, Toggle } from '@/ui/Field';

type AnnouncementEditorProps = { value: Announcement; errors: Record<string, string>; onChange: (next: Announcement) => void };

export function AnnouncementEditor({ value, errors, onChange }: AnnouncementEditorProps): ReactNode {
  function patch(change: Partial<Announcement>): void {
    onChange({ ...value, ...change });
  }
  return (
    <section className="card">
      <h2>Aviso de inauguração</h2>
      <Toggle label="Aviso ligado" isChecked={value.isEnabled} onChange={(isEnabled) => patch({ isEnabled })} />
      <div className="form-grid">
        <div className="is-wide"><Field label="Título" error={errors.title}>{(props) => <input {...props} value={value.title} onChange={(event) => patch({ title: event.target.value })} />}</Field></div>
        <div className="is-wide"><Field label="Mensagem">{(props) => <textarea {...props} value={value.message} onChange={(event) => patch({ message: event.target.value })} />}</Field></div>
        <Field label="Desconto" hint="Ex.: 10% OFF">{(props) => <input {...props} value={value.discountText} onChange={(event) => patch({ discountText: event.target.value })} />}</Field>
        <span />
        <div className="is-wide"><Field label="Condições" hint="Deixe vazio para mostrar “Condições completas em breve”.">{(props) => <textarea {...props} value={value.conditions} onChange={(event) => patch({ conditions: event.target.value })} />}</Field></div>
        <Field label="Texto do botão">{(props) => <input {...props} value={value.buttonLabel} onChange={(event) => patch({ buttonLabel: event.target.value })} />}</Field>
        <Field label="Link do botão" error={errors.buttonUrl}>{(props) => <input {...props} type="url" placeholder="https://" value={value.buttonUrl} onChange={(event) => patch({ buttonUrl: event.target.value })} />}</Field>
        <Field label="Começa em">{(props) => <input {...props} type="date" value={value.startsOn ?? ''} onChange={(event) => patch({ startsOn: event.target.value || null })} />}</Field>
        <Field label="Termina em" error={errors.endsOn}>{(props) => <input {...props} type="date" value={value.endsOn ?? ''} onChange={(event) => patch({ endsOn: event.target.value || null })} />}</Field>
      </div>
    </section>
  );
}
