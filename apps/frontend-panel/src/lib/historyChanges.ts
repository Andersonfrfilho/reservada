// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationKind, ReservationStatus } from '@/api/types';

import { formatCents } from './format';
import { RESERVATION_STATUS_LABEL } from './labels';

type RawChange = { field: string; from?: unknown; to?: unknown };

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;
const DEFAULT_ORIGIN_LABEL = { guest: 'pelo hóspede', whatsapp: 'pelo WhatsApp', asaas: 'pelo Asaas', stripe: 'pela Stripe', channel: 'pelo portal' } as const;
// The charge statuses a payment entry carries (from the provider's notice).
const PAYMENT_STATUS_LABEL: Readonly<Record<string, string>> = { pending: 'Pendente', authorized: 'Autorizado', approved: 'Aprovado', refunded: 'Estornado', chargeback: 'Contestado (chargeback)', failed: 'Recusado', cancelled: 'Cancelado' };
const FIELD_LABEL: Readonly<Record<string, string>> = {
  guests: 'Pessoas', adults: 'Adultos', children: 'Crianças', packageName: 'Pacote', guestName: 'Nome', reservedTime: 'Horário', notes: 'Observações', guestPhone: 'Telefone', guestEmail: 'E-mail', estimatedPriceCents: 'Valor',
};
const HIDDEN_VALUE_TEXT = 'alterado';
const EMPTY_VALUE_TEXT = '—';

function splitIso(isoDate: string): { day: number; month: number } | undefined {
  const [, month, day] = isoDate.split('-').map(Number);
  return month === undefined || day === undefined ? undefined : { day, month };
}

export function formatShortDay(isoDate: string): string {
  const parts = splitIso(isoDate);
  return parts === undefined ? isoDate : `${parts.day} ${MONTHS[parts.month - 1] ?? ''}`;
}

// "4–6 dez" inside one month, "28 nov – 2 dez" across two; a single day stays "4 dez".
export function formatShortRange(checkIn: string, checkOut: string | null): string {
  if (checkOut === null || checkOut === checkIn) return formatShortDay(checkIn);
  const start = splitIso(checkIn);
  const end = splitIso(checkOut);
  if (start === undefined || end === undefined) return `${checkIn} – ${checkOut}`;
  return start.month === end.month ? `${start.day}–${formatShortDay(checkOut)}` : `${formatShortDay(checkIn)} – ${formatShortDay(checkOut)}`;
}

function readChanges(metadata: Record<string, unknown> | null): RawChange[] {
  const raw = metadata?.['changes'];
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is RawChange => typeof item === 'object' && item !== null && typeof (item as RawChange).field === 'string');
}

function asText(value: unknown): string {
  return value === null || value === undefined || value === '' ? EMPTY_VALUE_TEXT : String(value);
}

function describeMoney(value: unknown): string {
  return typeof value === 'number' ? formatCents(value) : EMPTY_VALUE_TEXT;
}

function describeStatus(value: unknown): string {
  return RESERVATION_STATUS_LABEL[value as ReservationStatus] ?? asText(value);
}

function describeDates(params: { readonly checkIn: RawChange | undefined; readonly checkOut: RawChange | undefined; readonly kind: ReservationKind }): string | undefined {
  const { checkIn, checkOut, kind } = params;
  if (checkIn && checkOut) return `Datas: ${formatShortRange(String(checkIn.from), String(checkOut.from ?? null))} → ${formatShortRange(String(checkIn.to), String(checkOut.to ?? null))}`;
  if (checkIn) return `${kind === 'restaurant' ? 'Dia' : kind === 'event' ? 'Data' : 'Entrada'}: ${formatShortDay(String(checkIn.from))} → ${formatShortDay(String(checkIn.to))}`;
  if (checkOut) return `Saída: ${checkOut.from ? formatShortDay(String(checkOut.from)) : EMPTY_VALUE_TEXT} → ${checkOut.to ? formatShortDay(String(checkOut.to)) : EMPTY_VALUE_TEXT}`;
  return undefined;
}

// One readable line per changed field ("Datas: 4–6 dez → 11–13 dez", "Pessoas: 2 → 4"); fields the audit keeps without values read "alterado".
export function describeHistoryChanges(params: { readonly metadata: Record<string, unknown> | null; readonly kind: ReservationKind }): string[] {
  const changes = readChanges(params.metadata);
  const lines: string[] = [];
  const dates = describeDates({ checkIn: changes.find((change) => change.field === 'checkIn'), checkOut: changes.find((change) => change.field === 'checkOut'), kind: params.kind });
  if (dates) lines.push(dates);
  for (const change of changes) {
    if (change.field === 'checkIn' || change.field === 'checkOut') continue;
    if (change.field === 'status') lines.push(`Status: ${describeStatus(change.from)} → ${describeStatus(change.to)}`);
    else if (change.field === 'payment') lines.push(`Pagamento: ${PAYMENT_STATUS_LABEL[String(change.from)] ?? asText(change.from)} → ${PAYMENT_STATUS_LABEL[String(change.to)] ?? asText(change.to)}`);
    else if (change.field === 'estimatedPriceCents') lines.push(`Valor: ${describeMoney(change.from)} → ${describeMoney(change.to)}`);
    else if (change.from === undefined && change.to === undefined) lines.push(`${FIELD_LABEL[change.field] ?? change.field}: ${HIDDEN_VALUE_TEXT}`);
    else lines.push(`${FIELD_LABEL[change.field] ?? change.field}: ${asText(change.from)} → ${asText(change.to)}`);
  }
  const amountCents = params.metadata?.['amountCents'];
  if (typeof amountCents === 'number') lines.push(`Valor: ${formatCents(amountCents)}`);
  const hold = params.metadata?.['hold'];
  if (typeof hold === 'object' && hold !== null && typeof (hold as { totalCents?: unknown }).totalCents === 'number' && typeof (hold as { depositCents?: unknown }).depositCents === 'number') {
    const { totalCents, depositCents } = hold as { totalCents: number; depositCents: number };
    lines.push(depositCents >= totalCents ? `Reserva aguardando pagamento: valor total ${formatCents(totalCents)}` : `Reserva aguardando pagamento: sinal ${formatCents(depositCents)} de ${formatCents(totalCents)}`);
  }
  return lines;
}

// "pelo painel · Maria", "pelo hóspede", "pelo WhatsApp"; entries without origin (older ones) keep the actor name alone.
export function describeHistoryOrigin(params: { readonly metadata: Record<string, unknown> | null; readonly actorName: string | null }): string {
  const origin = params.metadata?.['origin'];
  if (origin === 'panel') return params.actorName ? `pelo painel · ${params.actorName}` : 'pelo painel';
  if (origin === 'guest' || origin === 'whatsapp' || origin === 'asaas' || origin === 'stripe' || origin === 'channel') return DEFAULT_ORIGIN_LABEL[origin];
  return params.actorName ?? 'Sistema';
}
