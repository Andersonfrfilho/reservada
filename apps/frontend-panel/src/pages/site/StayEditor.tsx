// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { EventSpacePresentation, StayPresentation } from '@/api/types';
import { Field, Toggle } from '@/ui/Field';

export const EMPTY_STAY: StayPresentation = { checkIn: '', checkOut: '', breakfast: '', notice: '' };
export const EMPTY_EVENT_SPACE: EventSpacePresentation = { hours: '' };

type StayEditorProps = {
  stay: StayPresentation | undefined;
  eventSpace: EventSpacePresentation | undefined;
  onChange: (next: { stay: StayPresentation; eventSpace: EventSpacePresentation }) => void;
};

export function StayEditor({ stay, eventSpace, onChange }: StayEditorProps): ReactNode {
  const currentStay = stay ?? EMPTY_STAY;
  const currentEventSpace = eventSpace ?? EMPTY_EVENT_SPACE;
  return (
    <section className="card" data-preview-field="stay">
      <h2>Hospedagem e eventos</h2>
      <p className="muted">Entrada e saída aparecem juntas; cada campo só aparece no site quando preenchido.</p>
      <div className="form-grid">
        <Field label="Entrada (check-in)" hint="Ex.: 14h">{(props) => <input {...props} maxLength={40} value={currentStay.checkIn} onChange={(event) => onChange({ stay: { ...currentStay, checkIn: event.target.value }, eventSpace: currentEventSpace })} />}</Field>
        <Field label="Saída (check-out)" hint="Ex.: 11h">{(props) => <input {...props} maxLength={40} value={currentStay.checkOut} onChange={(event) => onChange({ stay: { ...currentStay, checkOut: event.target.value }, eventSpace: currentEventSpace })} />}</Field>
        <div className="is-wide"><Field label="Café da manhã" hint="Texto que aparece como está.">{(props) => <input {...props} maxLength={120} value={currentStay.breakfast} onChange={(event) => onChange({ stay: { ...currentStay, breakfast: event.target.value }, eventSpace: currentEventSpace })} />}</Field></div>
        <div className="is-wide"><Field label="Destaque junto às datas" hint="Aviso curto acima do formulário de datas (ex.: os pacotes são de fim de semana).">{(props) => <textarea {...props} rows={3} maxLength={600} value={currentStay.notice ?? ''} onChange={(event) => onChange({ stay: { ...currentStay, notice: event.target.value }, eventSpace: currentEventSpace })} />}</Field></div>
        <div className="is-wide"><Field label="Horário do espaço de eventos" hint="Texto que aparece como está.">{(props) => <input {...props} maxLength={160} value={currentEventSpace.hours} onChange={(event) => onChange({ stay: currentStay, eventSpace: { hours: event.target.value } })} />}</Field></div>
      </div>
    </section>
  );
}
