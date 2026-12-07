// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { MessageRow, SessionRow } from '@adatechnology/meta-whatsapp-module';

import { chatChannelOf, type ChatChannel } from '@/modules/siteChat/chatChannel';

import { describeOutboundJob, stateOf, type OutboundDeliveryView, type OutboundJobRecord } from './resilience/outboundView';
import { OUTBOUND_STATE } from './resilience/staffOutbound.constant';

// Shapes of `@adatechnology/conversations-ui` (ConversationSummary, MessagePayload): the panel renders them as they come.
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
const RUNTIME_CONTEXT_PREFIX = '__';

export type ConversationSummaryView = {
  readonly id: string;
  readonly whatsappNumber: string;
  readonly clientName?: string;
  readonly lastContent?: string;
  readonly lastDirection?: 'inbound' | 'outbound';
  readonly lastAt: string;
  readonly lastInboundAt: string | null;
  readonly mode: 'bot' | 'human';
  readonly assignedUserId: string | null;
  readonly waitingHuman: boolean;
  readonly unread: number;
  readonly currentState: string;
  readonly channel: ChatChannel;
};

type InteractiveOptionView = { readonly id: string; readonly title: string; readonly description?: string };
type InteractivePayloadView = {
  readonly type: 'button' | 'list' | 'cta_url';
  readonly body: { readonly text: string };
  readonly action: {
    readonly name?: string;
    readonly parameters?: { readonly display_text: string; readonly url: string };
    readonly button?: string;
    readonly buttons?: readonly { readonly reply: InteractiveOptionView }[];
    readonly sections?: readonly { readonly title?: string; readonly rows: readonly InteractiveOptionView[] }[];
  };
};

type LocationView = { readonly latitude: number; readonly longitude: number; readonly name?: string; readonly address?: string };

export type MessagePayloadView = {
  readonly id: string;
  readonly type: 'text' | 'interactive' | 'image' | 'video' | 'audio' | 'document' | 'sticker' | 'template' | 'location';
  readonly payload?: InteractivePayloadView;
  readonly location?: LocationView;
  readonly content?: string;
  // Ready-to-show link of a file the company itself sends (the welcome sticker); files of customers go through `uploadId` and signed links.
  readonly mediaUrl?: string;
  readonly mimeType?: string;
  readonly filename?: string;
  readonly direction: 'inbound' | 'outbound';
  readonly sender: 'bot' | 'customer' | 'agent';
  readonly timestamp: string;
  readonly status?: string;
  readonly agentName?: string | null;
  // Only on a panel reply that is not delivered yet: where it is in the durable queue and whether "Reenviar" applies.
  readonly delivery?: OutboundDeliveryView;
};

export function isWindowOpen(params: { readonly lastInboundAt: Date | null; readonly now: Date }): boolean {
  return params.lastInboundAt !== null && params.now.getTime() - params.lastInboundAt.getTime() < WHATSAPP_WINDOW_MS;
}

export type SummaryRow = {
  readonly session: SessionRow;
  readonly contactName: string | null;
  readonly lastContent: string | null;
  readonly lastDirection: string | null;
  readonly unread: number;
};

export function toConversationSummary(row: SummaryRow): ConversationSummaryView {
  const { session } = row;
  return {
    id: session.id,
    whatsappNumber: session.whatsappNumber,
    ...(row.contactName ? { clientName: row.contactName } : {}),
    ...(row.lastContent ? { lastContent: row.lastContent } : {}),
    ...(row.lastDirection === 'inbound' || row.lastDirection === 'outbound' ? { lastDirection: row.lastDirection } : {}),
    lastAt: session.lastActivity.toISOString(),
    lastInboundAt: session.lastInboundAt?.toISOString() ?? null,
    mode: session.mode === 'human' ? 'human' : 'bot',
    assignedUserId: session.assignedUserId,
    waitingHuman: session.mode !== 'human' && session.humanRequestedAt !== null,
    unread: Number(row.unread),
    currentState: session.flowKey ? `${session.flowKey}:${session.currentNodeId ?? ''}` : session.currentState,
    channel: chatChannelOf(session.whatsappNumber),
  };
}

type StoredInteractive = {
  readonly kind?: string;
  readonly body?: string;
  readonly displayText?: string;
  readonly url?: string;
  readonly buttonLabel?: string;
  readonly buttons?: readonly InteractiveOptionView[];
  readonly sections?: readonly { readonly title?: string; readonly rows: readonly InteractiveOptionView[] }[];
};

function readInteractive(row: MessageRow): StoredInteractive | undefined {
  if (row.direction !== 'outbound') return undefined;
  const interactive = row.payload?.['interactive'];
  return interactive && typeof interactive === 'object' ? (interactive as StoredInteractive) : undefined;
}

function toInteractivePayload(params: { readonly interactive: StoredInteractive; readonly body: string }): InteractivePayloadView {
  const { interactive } = params;
  if (interactive.kind === 'cta_url') {
    return { type: 'cta_url', body: { text: params.body }, action: { name: 'cta_url', parameters: { display_text: interactive.displayText ?? '', url: interactive.url ?? '' } } };
  }
  if (interactive.kind === 'buttons') {
    return { type: 'button', body: { text: params.body }, action: { buttons: (interactive.buttons ?? []).map((reply) => ({ reply })) } };
  }
  return {
    type: 'list',
    body: { text: params.body },
    action: { ...(interactive.buttonLabel ? { button: interactive.buttonLabel } : {}), sections: interactive.sections ?? [] },
  };
}

const MEDIA_TYPES = new Set(['image', 'video', 'audio', 'document', 'sticker', 'template']);

function readOwnMedia(row: MessageRow): Pick<MessagePayloadView, 'mediaUrl' | 'mimeType' | 'filename'> {
  if (row.direction !== 'outbound' || !MEDIA_TYPES.has(row.type)) return {};
  const { mediaUrl, mimeType, filename } = row.payload ?? {};
  return {
    ...(typeof mediaUrl === 'string' ? { mediaUrl } : {}),
    ...(typeof mimeType === 'string' ? { mimeType } : {}),
    ...(typeof filename === 'string' ? { filename } : {}),
  };
}

function readLocation(row: MessageRow): LocationView | undefined {
  const location = row.payload?.['location'] as Partial<LocationView> | undefined;
  if (row.type !== 'location' || typeof location?.latitude !== 'number' || typeof location.longitude !== 'number') return undefined;
  return { latitude: location.latitude, longitude: location.longitude, ...(location.name ? { name: location.name } : {}), ...(location.address ? { address: location.address } : {}) };
}

function messageTypeOf(row: MessageRow): MessagePayloadView['type'] {
  return MEDIA_TYPES.has(row.type) ? (row.type as MessagePayloadView['type']) : 'text';
}

export function toMessagePayload(params: { readonly row: MessageRow; readonly agentName: string | null }): MessagePayloadView {
  const { row } = params;
  const interactive = readInteractive(row);
  const location = readLocation(row);
  const content = row.content ?? '';
  return {
    id: row.id,
    type: interactive ? 'interactive' : location ? 'location' : messageTypeOf(row),
    ...(location ? { location } : {}),
    ...(interactive ? { payload: toInteractivePayload({ interactive, body: content }) } : {}),
    content,
    ...readOwnMedia(row),
    direction: row.direction === 'inbound' ? 'inbound' : 'outbound',
    sender: row.sender === 'customer' || row.sender === 'agent' ? row.sender : 'bot',
    timestamp: row.createdAt.toISOString(),
    ...(row.status ? { status: row.status } : {}),
    agentName: params.agentName,
  };
}

// Answers the bot collected; the flow runner's own bookkeeping (`__flow`) stays out of the panel.
export function toVisibleContext(context: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(context).filter(([key]) => !key.startsWith(RUNTIME_CONTEXT_PREFIX)));
}

// A panel reply still in the queue: `queued` and `failed` are the statuses the conversations UI already draws (clock and warning).
export function toQueuedMessagePayload(params: { readonly job: OutboundJobRecord; readonly agentName: string | null; readonly now: Date }): MessagePayloadView {
  const { job } = params;
  const delivery = describeOutboundJob({ job, now: params.now });
  return {
    id: job.id, type: 'text', content: job.body, direction: 'outbound', sender: 'agent', timestamp: job.createdAt.toISOString(),
    status: stateOf({ job, now: params.now }) === OUTBOUND_STATE.FAILED ? 'failed' : 'queued', agentName: params.agentName, delivery,
  };
}
