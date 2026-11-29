// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { EventSpacePresentation, LodgingPresentation, StayPresentation } from '@/api/types';
import { Field, Toggle } from '@/ui/Field';
import { TranslationsField } from '@/translations/TranslationsField';

export const EMPTY_STAY: StayPresentation = { checkIn: '', checkOut: '', breakfast: '', notice: '' };
export const EMPTY_EVENT_SPACE: EventSpacePresentation = { hours: '' };

type StayEditorProps = {
  stay: StayPresentation | undefined;
  eventSpace: EventSpacePresentation | undefined;
  lodging: LodgingPresentation | undefined;
  onChange: (next: { stay: StayPresentation; eventSpace: EventSpacePresentation; lodging: LodgingPresentation }) => void;
};

export function StayEditor({ stay, eventSpace, lodging, onChange }: StayEditorProps): ReactNode {
  const currentStay = stay ?? EMPTY_STAY;
  const currentEventSpace = eventSpace ?? EMPTY_EVENT_SPACE;
  const currentLodging = lodging ?? { title: '' };
  return (
    <section className="card" data-preview-field="stay">
      <h2>Hospedagem e eventos</h2>
      <p className="muted">Entrada e saída aparecem juntas; cada campo só aparece no site quando preenchido.</p>
      <div className="form-grid">
        <Field label="Entrada (check-in)" hint="Ex.: 14h">{(props) => <input {...props} maxLength={40} value={currentStay.checkIn} onChange={(event) => onChange({ stay: { ...currentStay, checkIn: event.target.value }, eventSpace: currentEventSpace, lodging: currentLodging })} />}</Field>
        <Field label="Saída (check-out)" hint="Ex.: 11h">{(props) => <input {...props} maxLength={40} value={currentStay.checkOut} onChange={(event) => onChange({ stay: { ...currentStay, checkOut: event.target.value }, eventSpace: currentEventSpace, lodging: currentLodging })} />}</Field>
        <div className="is-wide"><Field label="Café da manhã" hint="Texto que aparece como está.">{(props) => <input {...props} maxLength={120} value={currentStay.breakfast} onChange={(event) => onChange({ stay: { ...currentStay, breakfast: event.target.value }, eventSpace: currentEventSpace, lodging: currentLodging })} />}</Field></div>
        <div className="is-wide"><Field label="Destaque junto às datas" hint="Aviso curto acima do formulário de datas (ex.: os pacotes são de fim de semana).">{(props) => <textarea {...props} rows={3} maxLength={600} value={currentStay.notice ?? ''} onChange={(event) => onChange({ stay: { ...currentStay, notice: event.target.value }, eventSpace: currentEventSpace, lodging: currentLodging })} />}</Field></div>
        <TranslationsField entityType="site" entityKey="site" path="stay.notice" label="Destaque junto às datas" />
        <Field label="Dias de antecedência do aviso de temporada" hint="O aviso da temporada aparece no site a partir de tantos dias antes dela começar (padrão 60).">{(props) => <input {...props} type="number" min={1} max={365} value={currentStay.seasonNoticeDays ?? 60} onChange={(event) => onChange({ stay: { ...currentStay, seasonNoticeDays: Math.min(365, Math.max(1, Number(event.target.value) || 60)) }, eventSpace: currentEventSpace, lodging: currentLodging })} />}</Field>
        <Field label="Título da página de hospedagem" hint="Ex.: Chalés e casa de temporada. Vazio mostra &quot;Tudo o que oferecemos&quot;.">{(props) => <input {...props} maxLength={80} value={currentLodging.title} onChange={(event) => onChange({ stay: currentStay, eventSpace: currentEventSpace, lodging: { title: event.target.value } })} />}</Field>
        <TranslationsField entityType="site" entityKey="site" path="lodging.title" label="Título da página de hospedagem" />
        <div className="is-wide"><Field label="Horário do espaço de eventos" hint="Texto que aparece como está.">{(props) => <input {...props} maxLength={160} value={currentEventSpace.hours} onChange={(event) => onChange({ stay: currentStay, lodging: currentLodging, eventSpace: { ...currentEventSpace, hours: event.target.value } })} />}</Field></div>
      </div>
    </section>
  );
}
