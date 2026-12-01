// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describeIsoDate } from '@/shared/time/dates';

// WhatsApp templates the team may send about a reservation when the 24 h window is closed. Each one must be approved by
// Meta under the same name and language in the company's WhatsApp account; sending is always a manual action (charged by Meta).
export type ReservationTemplateSubject = {
  readonly guestName: string; readonly code: string; readonly status: string; readonly checkIn: string; readonly checkOut: string | null;
};

export type ReservationTemplate = {
  readonly name: string;
  readonly label: string;
  readonly languageCode: string;
  // Body as submitted to Meta: {{1}}…{{n}} in order.
  readonly body: string;
  readonly parametersOf: (subject: ReservationTemplateSubject) => readonly string[] | undefined;
};

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

export const RESERVATION_TEMPLATES: readonly ReservationTemplate[] = [
  {
    name: 'reserva_recebida',
    label: 'Pedido de reserva recebido',
    languageCode: 'pt_BR',
    body: 'Oi, {{1}}! Recebemos seu pedido de reserva *{{2}}* para {{3}} a {{4}} 🌿 Estamos conferindo a disponibilidade e já te respondemos.',
    // A stay still waiting for the team: the text names an arrival and a departure and says it is being checked.
    parametersOf: (subject) => (subject.checkOut && subject.status === 'pending'
      ? [firstName(subject.guestName), subject.code, describeIsoDate(subject.checkIn), describeIsoDate(subject.checkOut)] : undefined),
  },
];

export function fillTemplate(params: { readonly body: string; readonly parameters: readonly string[] }): string {
  return params.body.replace(/\{\{(\d+)\}\}/g, (match, index: string) => params.parameters[Number(index) - 1] ?? match);
}

export type ReservationTemplateOption = { readonly name: string; readonly label: string; readonly preview: string };

export function templateOptionsFor(subject: ReservationTemplateSubject): ReservationTemplateOption[] {
  return RESERVATION_TEMPLATES.flatMap((template) => {
    const parameters = template.parametersOf(subject);
    return parameters ? [{ name: template.name, label: template.label, preview: fillTemplate({ body: template.body, parameters }) }] : [];
  });
}
