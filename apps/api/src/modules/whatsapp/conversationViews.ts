// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isPreviewContact } from '@adatechnology/meta-whatsapp-contracts';
import type { MessageRow, SessionRow } from '@adatechnology/meta-whatsapp-module';

import { formatPhone } from '@/shared/text/formatters';
import { describeIsoDate } from '@/shared/time/dates';

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
const PREVIEW_LENGTH = 90;
const PANEL_MODE = { BOT: 'bot', WAITING_HUMAN: 'waiting_human', HUMAN: 'human' } as const;
export type PanelMode = (typeof PANEL_MODE)[keyof typeof PANEL_MODE];
export const PANEL_MODES = [PANEL_MODE.BOT, PANEL_MODE.WAITING_HUMAN, PANEL_MODE.HUMAN] as const;
const AUTHOR_BY_SENDER: Readonly<Record<string, string>> = { customer: 'contact', bot: 'bot', agent: 'staff' };

export type ConversationSummary = {
  readonly id: string;
  readonly contact: { id: string; name: string | null; phone: string; phoneFormatted: string };
  readonly mode: PanelMode;
  readonly state: string;
  readonly lastMessageAt: string;
  readonly lastMessagePreview: string;
  readonly unreadCount: number;
  readonly handoffRequestedAt: string | null;
  readonly handoffReason: string | null;
  readonly assignedStaff: { id: string; name: string } | null;
  readonly isWindowOpen: boolean;
};

export type ConversationDetail = ConversationSummary & {
  readonly collectedSummary: { label: string; value: string }[];
  readonly windowClosesAt: string | null;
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

export function toPanelMode(session: Pick<SessionRow, 'mode' | 'humanRequestedAt'>): PanelMode {
  if (session.mode === PANEL_MODE.HUMAN) return PANEL_MODE.HUMAN;
  return session.humanRequestedAt ? PANEL_MODE.WAITING_HUMAN : PANEL_MODE.BOT;
}

export function isWindowOpen(params: { readonly lastInboundAt: Date | null; readonly now: Date }): boolean {
  return params.lastInboundAt !== null && params.now.getTime() - params.lastInboundAt.getTime() < WHATSAPP_WINDOW_MS;
}

export type SummaryRow = {
  readonly session: SessionRow;
  readonly contactId: string | null;
  readonly contactName: string | null;
  readonly staffName: string | null;
  readonly lastContent: string | null;
  readonly unread: number;
};

// Simulator numbers carry a leading 0 (no real wa_id starts with it); show the phone the tester typed.
function formatContactPhone(whatsappNumber: string): string {
  return formatPhone(isPreviewContact(whatsappNumber) ? whatsappNumber.slice(1) : whatsappNumber);
}

export function toConversationSummary(params: { readonly row: SummaryRow; readonly now: Date }): ConversationSummary {
  const { session } = params.row;
  const preview = (params.row.lastContent ?? '').replace(/[*_~]/g, '').replace(/\s+/g, ' ').trim();
  return {
    id: session.id,
    contact: { id: params.row.contactId ?? '', name: params.row.contactName, phone: session.whatsappNumber, phoneFormatted: formatContactPhone(session.whatsappNumber) },
    mode: toPanelMode(session),
    state: session.flowKey ? `${session.flowKey}:${session.currentNodeId ?? ''}` : session.currentState,
    lastMessageAt: session.lastActivity.toISOString(),
    lastMessagePreview: preview.length > PREVIEW_LENGTH ? `${preview.slice(0, PREVIEW_LENGTH - 1)}…` : preview,
    unreadCount: Number(params.row.unread),
    handoffRequestedAt: session.humanRequestedAt?.toISOString() ?? null,
    handoffReason: null,
    assignedStaff: session.assignedUserId && params.row.staffName ? { id: session.assignedUserId, name: params.row.staffName } : null,
    isWindowOpen: isWindowOpen({ lastInboundAt: session.lastInboundAt, now: params.now }),
  };
}

type InteractivePayload = {
  readonly kind?: string;
  readonly buttons?: readonly { id: string; title: string }[];
  readonly sections?: readonly { rows: readonly { id: string; title: string; description?: string }[] }[];
};

function readInteractive(row: MessageRow): InteractivePayload | undefined {
  if (row.direction !== 'outbound') return undefined;
  const interactive = row.payload?.['interactive'];
  return interactive && typeof interactive === 'object' ? (interactive as InteractivePayload) : undefined;
}

export function toMessageView(params: { readonly row: MessageRow; readonly staffName: string | null }): MessageView {
  const { row } = params;
  const interactive = readInteractive(row);
  const options = interactive?.buttons ?? interactive?.sections?.flatMap((section) => section.rows) ?? [];
  return {
    id: row.id,
    direction: row.direction,
    author: AUTHOR_BY_SENDER[row.sender] ?? row.sender,
    staffName: params.staffName,
    kind: interactive?.kind ?? row.type,
    body: row.content ?? '',
    options: options.map((option) => ({ ...option })),
    deliveryStatus: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

const CONTEXT_LABEL: Readonly<Record<string, string>> = {
  checkIn: 'Entrada', checkOut: 'Saída', guests: 'Pessoas', guestName: 'Nome', notes: 'Observação',
  orderDate: 'Dia do pedido', orderTime: 'Horário', people: 'Pessoas', reservationCode: 'Pedido de reserva', orderCode: 'Pedido do restaurante',
};
const DATE_KEYS = new Set(['checkIn', 'checkOut', 'orderDate']);

export function buildCollectedSummary(context: Record<string, unknown>): { label: string; value: string }[] {
  return Object.entries(CONTEXT_LABEL).flatMap(([key, label]) => {
    const value = context[key];
    if (typeof value !== 'string' && typeof value !== 'number') return [];
    if (value === '') return [];
    return [{ label, value: DATE_KEYS.has(key) && typeof value === 'string' ? describeIsoDate(value) : String(value) }];
  });
}
