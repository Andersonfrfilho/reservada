// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { contacts, conversations, messages } from '@/infra/database/schema';
import { formatPhone } from '@/shared/text/formatters';
import { formatMoney } from '@/shared/text/formatters';
import { describeIsoDate } from '@/shared/time/dates';

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
const PREVIEW_LENGTH = 90;

type ConversationRow = typeof conversations.$inferSelect;
type ContactRow = typeof contacts.$inferSelect;
type MessageRow = typeof messages.$inferSelect;

export type ConversationSummary = {
  readonly id: string;
  readonly contact: { id: string; name: string | null; phone: string; phoneFormatted: string };
  readonly mode: string;
  readonly state: string;
  readonly lastMessageAt: string;
  readonly lastMessagePreview: string;
  readonly unreadCount: number;
  readonly handoffRequestedAt: string | null;
  readonly handoffReason: string | null;
  readonly assignedStaff: { id: string; name: string } | null;
  readonly isWindowOpen: boolean;
};

export type MessageView = {
  readonly id: string;
  readonly direction: string;
  readonly author: string;
  readonly staffName: string | null;
  readonly kind: string;
  readonly body: string;
  readonly options: { id: string; title: string; description?: string }[];
  readonly deliveryStatus: string | null;
  readonly createdAt: string;
};

export function isWindowOpen(params: { readonly lastInboundAt: Date | null; readonly now: Date }): boolean {
  return params.lastInboundAt !== null && params.now.getTime() - params.lastInboundAt.getTime() < WHATSAPP_WINDOW_MS;
}

export function toConversationSummary(params: {
  readonly conversation: ConversationRow;
  readonly contact: ContactRow;
  readonly lastMessage: string | undefined;
  readonly assignedStaff: { id: string; name: string } | null;
  readonly now: Date;
}): ConversationSummary {
  const { conversation, contact } = params;
  const preview = (params.lastMessage ?? '').replace(/[*_~]/g, '').replace(/\s+/g, ' ').trim();
  return {
    id: conversation.id,
    contact: { id: contact.id, name: contact.name, phone: contact.phone, phoneFormatted: formatPhone(contact.phone) },
    mode: conversation.mode,
    state: conversation.state,
    lastMessageAt: conversation.lastMessageAt.toISOString(),
    lastMessagePreview: preview.length > PREVIEW_LENGTH ? `${preview.slice(0, PREVIEW_LENGTH - 1)}…` : preview,
    unreadCount: conversation.unreadCount,
    handoffRequestedAt: conversation.handoffRequestedAt?.toISOString() ?? null,
    handoffReason: conversation.handoffReason,
    assignedStaff: params.assignedStaff,
    isWindowOpen: isWindowOpen({ lastInboundAt: conversation.lastInboundAt, now: params.now }),
  };
}

export function toMessageView(params: { readonly row: MessageRow; readonly staffName: string | null }): MessageView {
  const { row } = params;
  const options = Array.isArray(row.payload['options']) ? (row.payload['options'] as MessageView['options']) : [];
  return {
    id: row.id,
    direction: row.direction,
    author: row.author,
    staffName: params.staffName,
    kind: row.kind,
    body: row.body,
    options,
    deliveryStatus: row.deliveryStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

type SummaryLine = { readonly label: string; readonly value: string };
const KIND_LABEL: Record<string, string> = { lodging: 'Hospedagem', event: 'Evento' };
const HANDOFF_REASON_LABEL: Record<string, string> = {
  requested: 'Pediu para falar com a equipe',
  not_understood: 'O robô não entendeu as mensagens',
  invalid_answers: 'Respostas inválidas repetidas',
};

export function buildCollectedSummary(params: { readonly data: Record<string, unknown>; readonly handoffReason: string | null }): SummaryLine[] {
  const lines: SummaryLine[] = [];
  if (params.handoffReason) {
    const [reason = '', outOfHours] = params.handoffReason.split(':');
    lines.push({ label: 'Motivo', value: `${HANDOFF_REASON_LABEL[reason] ?? reason}${outOfHours ? ' (fora do horário)' : ''}` });
  }
  const reservation = params.data['reservation'] as Record<string, unknown> | undefined;
  if (reservation) lines.push(...describeReservationDraft(reservation));
  const order = params.data['order'] as Record<string, unknown> | undefined;
  if (order) lines.push(...describeOrderDraft(order));
  if (typeof params.data['lastReservationCode'] === 'string') lines.push({ label: 'Pedido de reserva', value: params.data['lastReservationCode'] });
  if (typeof params.data['lastOrderCode'] === 'string') lines.push({ label: 'Pedido do restaurante', value: params.data['lastOrderCode'] });
  return lines;
}

function describeReservationDraft(draft: Record<string, unknown>): SummaryLine[] {
  const lines: SummaryLine[] = [];
  if (typeof draft['kind'] === 'string') lines.push({ label: 'Tipo', value: KIND_LABEL[draft['kind']] ?? draft['kind'] });
  if (typeof draft['packageName'] === 'string') lines.push({ label: 'Pacote', value: draft['packageName'] });
  if (typeof draft['checkIn'] === 'string') lines.push({ label: 'Entrada', value: describeIsoDate(draft['checkIn']) });
  if (typeof draft['checkOut'] === 'string') lines.push({ label: 'Saída', value: describeIsoDate(draft['checkOut']) });
  if (typeof draft['guests'] === 'number') lines.push({ label: 'Pessoas', value: String(draft['guests']) });
  if (typeof draft['name'] === 'string') lines.push({ label: 'Nome', value: draft['name'] });
  if (typeof draft['notes'] === 'string' && draft['notes']) lines.push({ label: 'Observação', value: draft['notes'] });
  return lines;
}

function describeOrderDraft(draft: Record<string, unknown>): SummaryLine[] {
  const lines: SummaryLine[] = [];
  if (typeof draft['date'] === 'string') lines.push({ label: 'Dia do pedido', value: `${describeIsoDate(draft['date'])}${typeof draft['time'] === 'string' ? ` às ${draft['time']}` : ''}` });
  if (typeof draft['people'] === 'number') lines.push({ label: 'Pessoas', value: String(draft['people']) });
  const items = Array.isArray(draft['items']) ? (draft['items'] as { name: string; quantity: number; priceCents: number }[]) : [];
  if (items.length > 0) {
    lines.push({ label: 'Itens', value: items.map((item) => `${item.quantity}x ${item.name}`).join(', ') });
    lines.push({ label: 'Total', value: formatMoney(items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0)) });
  }
  return lines;
}
