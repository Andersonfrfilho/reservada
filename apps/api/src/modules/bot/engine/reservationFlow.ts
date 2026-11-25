// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { normalizeText, truncate } from '@/shared/text/normalizeText';
import { describeIsoDate } from '@/shared/time/dates';

import type { BotTextKey } from '../shared/botTexts.constant';
import { STATE, anythingElseMessage, invalidAnswer, say, withoutCounters } from './commonReplies';
import type { BotContext, ConversationData, InboundInput, OutgoingMessage, StepParams, StepResult } from './engine.types';
import { COMMON_OPTION, REPLY_ID, buttonsMessage, choiceMessage, textMessage } from './messageBuilders';
import { readDate, readGuests, readName, readNotes } from './inputReaders';

export const RESERVATION_STATE = {
  KIND: 'reservation.kind',
  PACKAGE: 'reservation.package',
  CHECK_IN: 'reservation.check_in',
  CHECK_OUT: 'reservation.check_out',
  GUESTS: 'reservation.guests',
  NAME: 'reservation.name',
  NOTES: 'reservation.notes',
  CONFIRM: 'reservation.confirm',
} as const;

type ReservationDraft = {
  kind?: 'lodging' | 'event';
  packageId?: string | null;
  packageName?: string | null;
  checkIn?: string;
  checkOut?: string | null;
  guests?: number;
  name?: string;
  notes?: string;
};

type Preset = { readonly kind: 'lodging' | 'event'; readonly packageId: string; readonly packageName: string };

const KIND_LABEL = { lodging: 'Hospedagem', event: 'Evento' } as const;

function draftOf(data: ConversationData): ReservationDraft {
  return (data['reservation'] as ReservationDraft | undefined) ?? {};
}

function withDraft(params: { readonly data: ConversationData; readonly draft: ReservationDraft }): ConversationData {
  return { ...withoutCounters(params.data), reservation: params.draft };
}

export async function startReservation(params: { readonly context: BotContext; readonly data: ConversationData; readonly preset?: Preset | undefined }): Promise<StepResult> {
  const intro = textMessage(say({ context: params.context, key: 'reservation_intro' }));
  if (params.preset) {
    const draft: ReservationDraft = { kind: params.preset.kind, packageId: params.preset.packageId, packageName: params.preset.packageName };
    return ask({ context: params.context, data: withDraft({ data: {}, draft }), state: RESERVATION_STATE.CHECK_IN, prefix: [intro] });
  }
  return ask({ context: params.context, data: withDraft({ data: {}, draft: {} }), state: RESERVATION_STATE.KIND, prefix: [intro] });
}

export async function ask(params: {
  readonly context: BotContext;
  readonly data: ConversationData;
  readonly state: string;
  readonly prefix?: readonly OutgoingMessage[];
}): Promise<StepResult> {
  const question = await questionFor(params);
  return { replies: [...(params.prefix ?? []), question], state: params.state, data: params.data };
}

async function questionFor(params: { readonly context: BotContext; readonly data: ConversationData; readonly state: string }): Promise<OutgoingMessage> {
  const { context } = params;
  const draft = draftOf(params.data);
  switch (params.state) {
    case RESERVATION_STATE.KIND:
      return buttonsMessage({ body: say({ context, key: 'reservation_ask_kind' }), options: [
        { id: REPLY_ID.KIND_LODGING, title: '🏡 Hospedagem' },
        { id: REPLY_ID.KIND_EVENT, title: '🎉 Evento' },
      ] });
    case RESERVATION_STATE.PACKAGE: {
      const packages = await context.ports.listPackages(draft.kind ?? 'lodging');
      return choiceMessage({ body: say({ context, key: 'reservation_ask_package' }), buttonText: 'Ver pacotes', options: [
        ...packages.map((item) => ({ id: `${REPLY_ID.PACKAGE_PREFIX}${item.id}`, title: `📦 ${item.name}` })),
        { id: REPLY_ID.PACKAGE_UNKNOWN, title: '🤷 Ainda não sei' },
      ].slice(0, 10) });
    }
    case RESERVATION_STATE.CHECK_IN:
      return textMessage(say({ context, key: draft.kind === 'event' ? 'reservation_ask_event_date' : 'reservation_ask_checkin' }));
    case RESERVATION_STATE.CHECK_OUT:
      return textMessage(say({ context, key: 'reservation_ask_checkout' }));
    case RESERVATION_STATE.GUESTS:
      return textMessage(say({ context, key: 'reservation_ask_guests' }));
    case RESERVATION_STATE.NAME:
      return nameQuestion(context);
    case RESERVATION_STATE.NOTES:
      return buttonsMessage({ body: say({ context, key: 'reservation_ask_notes' }), options: [COMMON_OPTION.SKIP] });
    default:
      return buttonsMessage({ body: buildSummary(draft), options: [
        { id: REPLY_ID.CONFIRM, title: '✅ Enviar pedido' }, COMMON_OPTION.RESTART, COMMON_OPTION.CANCEL,
      ] });
  }
}

function nameQuestion(context: BotContext): OutgoingMessage {
  const body = say({ context, key: 'reservation_ask_name' });
  const firstName = context.contactName?.trim().split(/\s+/)[0];
  if (!firstName) return textMessage(body);
  return buttonsMessage({ body: `${body} Se for outro nome, é só escrever.`, options: [
    { id: REPLY_ID.NAME_PROFILE, title: truncate(`✅ ${firstName}`, 20) },
  ] });
}

export function buildSummary(draft: ReservationDraft): string {
  const kindLabel = draft.kind ? KIND_LABEL[draft.kind] : '';
  const lines = ['Confere se está tudo certinho 👇', '', `${draft.kind === 'event' ? '🎉' : '🏡'} *${kindLabel}*${draft.packageName ? ` — ${draft.packageName}` : ''}`];
  if (draft.checkIn) lines.push(`📅 ${describeIsoDate(draft.checkIn)}${draft.checkOut ? ` → ${describeIsoDate(draft.checkOut)}` : ''}`);
  if (draft.guests) lines.push(`👥 ${draft.guests} ${draft.guests === 1 ? 'pessoa' : 'pessoas'}`);
  if (draft.name) lines.push(`🙂 ${draft.name}`);
  if (draft.notes) lines.push(`📝 ${draft.notes}`);
  return lines.join('\n');
}

export async function handleReservation(params: StepParams): Promise<StepResult> {
  const { input, context, state, data } = params;
  const draft = draftOf(data);
  if (isReply(input, REPLY_ID.CANCEL)) return cancelled(context);
  if (isReply(input, REPLY_ID.RESTART)) return startReservation({ context, data: {} });
  const outcome = await applyAnswer({ input, context, state, draft });
  if (outcome !== 'submit' && 'invalid' in outcome) {
    const reask = await questionFor({ context, data, state });
    return invalidAnswer({ context, state, data, key: outcome.invalid, reask });
  }
  if (outcome === 'submit') return submit({ context, draft });
  return ask({ context, data: withDraft({ data, draft: outcome.draft }), state: outcome.next });
}

function isReply(input: InboundInput, replyId: string): boolean {
  return input.kind === 'reply' && input.replyId === replyId;
}

type AnswerOutcome = { readonly invalid: BotTextKey } | 'submit' | { readonly draft: ReservationDraft; readonly next: string };
const INVALID_CHOICE: AnswerOutcome = { invalid: 'fallback' };
const INVALID_NUMBER: AnswerOutcome = { invalid: 'invalid_number' };

async function applyAnswer(params: { input: InboundInput; context: BotContext; state: string; draft: ReservationDraft }): Promise<AnswerOutcome> {
  const { input, context, state, draft } = params;
  switch (state) {
    case RESERVATION_STATE.KIND: return applyKind({ input, context, draft });
    case RESERVATION_STATE.PACKAGE: return applyPackage({ input, context, draft });
    case RESERVATION_STATE.CHECK_IN: {
      const checkIn = readDate({ input, context });
      if (typeof checkIn !== 'string') return checkIn;
      return { draft: { ...draft, checkIn }, next: draft.kind === 'event' ? RESERVATION_STATE.GUESTS : RESERVATION_STATE.CHECK_OUT };
    }
    case RESERVATION_STATE.CHECK_OUT: {
      const checkOut = readDate({ input, context });
      if (typeof checkOut !== 'string') return checkOut;
      if (!draft.checkIn || checkOut <= draft.checkIn) return { invalid: 'past_date' };
      return { draft: { ...draft, checkOut }, next: RESERVATION_STATE.GUESTS };
    }
    case RESERVATION_STATE.GUESTS: {
      const guests = readGuests(input);
      return guests ? { draft: { ...draft, guests }, next: RESERVATION_STATE.NAME } : INVALID_NUMBER;
    }
    case RESERVATION_STATE.NAME: {
      const name = readName({ input, context });
      return name ? { draft: { ...draft, name }, next: RESERVATION_STATE.NOTES } : INVALID_CHOICE;
    }
    case RESERVATION_STATE.NOTES: {
      const notes = readNotes(input);
      return notes === undefined ? INVALID_CHOICE : { draft: { ...draft, notes }, next: RESERVATION_STATE.CONFIRM };
    }
    default:
      return isReply(input, REPLY_ID.CONFIRM) ? 'submit' : INVALID_CHOICE;
  }
}

async function applyKind(params: { input: InboundInput; context: BotContext; draft: ReservationDraft }): Promise<AnswerOutcome> {
  const { input } = params;
  const text = input.kind === 'text' ? normalizeText(input.text) : '';
  const kind: 'lodging' | 'event' | undefined = isReply(input, REPLY_ID.KIND_EVENT) || /evento|festa|casamento|aniversario/.test(text) ? 'event'
    : isReply(input, REPLY_ID.KIND_LODGING) || /hosped|casa|chale|pernoite|fim de semana/.test(text) ? 'lodging' : undefined;
  if (!kind) return INVALID_CHOICE;
  const packages = await params.context.ports.listPackages(kind);
  const draft: ReservationDraft = { ...params.draft, kind, packageId: null, packageName: null };
  return { draft, next: packages.length > 0 ? RESERVATION_STATE.PACKAGE : RESERVATION_STATE.CHECK_IN };
}

async function applyPackage(params: { input: InboundInput; context: BotContext; draft: ReservationDraft }): Promise<AnswerOutcome> {
  const { input, draft } = params;
  if (input.kind !== 'reply') return INVALID_CHOICE;
  if (input.replyId === REPLY_ID.PACKAGE_UNKNOWN) return { draft: { ...draft, packageId: null, packageName: null }, next: RESERVATION_STATE.CHECK_IN };
  const packageId = input.replyId.slice(REPLY_ID.PACKAGE_PREFIX.length);
  const item = (await params.context.ports.listPackages(draft.kind ?? 'lodging')).find((candidate) => candidate.id === packageId);
  if (!item) return INVALID_CHOICE;
  return { draft: { ...draft, packageId: item.id, packageName: item.name }, next: RESERVATION_STATE.CHECK_IN };
}

async function submit(params: { readonly context: BotContext; readonly draft: ReservationDraft }): Promise<StepResult> {
  const { context, draft } = params;
  if (!draft.kind || !draft.checkIn || !draft.guests || !draft.name) return startReservation({ context, data: {} });
  const { code } = await context.ports.createReservation({
    kind: draft.kind,
    packageId: draft.packageId ?? null,
    guestName: draft.name,
    checkIn: draft.checkIn,
    checkOut: draft.checkOut ?? null,
    guests: draft.guests,
    notes: draft.notes ?? '',
  });
  return {
    replies: [textMessage(say({ context, key: 'reservation_confirmed', values: { codigo: code } })), anythingElseMessage(context)],
    state: STATE.MENU,
    data: { lastReservationCode: code },
  };
}

function cancelled(context: BotContext): StepResult {
  return { replies: [textMessage(say({ context, key: 'flow_cancelled' })), anythingElseMessage(context)], state: STATE.MENU, data: {} };
}
