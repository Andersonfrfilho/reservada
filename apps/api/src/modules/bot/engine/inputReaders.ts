// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDays, parseBrazilianDate, parseTimeOfDay, readLocalClock } from '@/shared/time/dates';
import { truncate } from '@/shared/text/normalizeText';

import type { BotTextKey } from '../shared/botTexts.constant';
import type { BotContext, InboundInput } from './engine.types';
import { REPLY_ID } from './messageBuilders';

const MAXIMUM_PEOPLE = 1000;
const MAXIMUM_NOTES_LENGTH = 500;
const MAXIMUM_NAME_LENGTH = 120;

export type InvalidReading = { readonly invalid: BotTextKey };

export function todayFor(context: BotContext): string {
  return readLocalClock({ now: context.now, timezone: context.timezone }).date;
}

export function readDate(params: { readonly input: InboundInput; readonly context: BotContext }): string | InvalidReading {
  const today = todayFor(params.context);
  const { input } = params;
  if (input.kind === 'reply' && input.replyId === REPLY_ID.DATE_TODAY) return today;
  if (input.kind === 'reply' && input.replyId === REPLY_ID.DATE_TOMORROW) return addDays({ isoDate: today, days: 1 });
  if (input.kind !== 'text') return { invalid: 'invalid_date' };
  const parsed = parseBrazilianDate({ input: input.text, today });
  if (!parsed) return { invalid: 'invalid_date' };
  if (parsed < today) return { invalid: 'past_date' };
  return parsed;
}

export function readTime(input: InboundInput): string | undefined {
  if (input.kind !== 'text') return undefined;
  return parseTimeOfDay(input.text);
}

export function readPositiveInteger(params: { readonly input: InboundInput; readonly maximum: number }): number | undefined {
  const { input } = params;
  const raw = input.kind === 'text' ? input.text : input.kind === 'reply' && input.replyId.startsWith(REPLY_ID.QUANTITY_PREFIX)
    ? input.replyId.slice(REPLY_ID.QUANTITY_PREFIX.length) : '';
  const match = /^\s*(\d{1,4})\b/.exec(raw);
  if (!match) return undefined;
  const value = Number(match[1]);
  return value >= 1 && value <= params.maximum ? value : undefined;
}

export function readGuests(input: InboundInput): number | undefined {
  return readPositiveInteger({ input, maximum: MAXIMUM_PEOPLE });
}

export function readName(params: { readonly input: InboundInput; readonly context: BotContext }): string | undefined {
  const { input, context } = params;
  if (input.kind === 'reply' && input.replyId === REPLY_ID.NAME_PROFILE) return context.contactName?.trim() || undefined;
  if (input.kind !== 'text') return undefined;
  const name = input.text.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || !/\p{L}/u.test(name)) return undefined;
  return truncate(name, MAXIMUM_NAME_LENGTH);
}

export function readNotes(input: InboundInput): string | undefined {
  if (input.kind === 'reply' && input.replyId === REPLY_ID.SKIP) return '';
  if (input.kind !== 'text') return undefined;
  return truncate(input.text.trim(), MAXIMUM_NOTES_LENGTH);
}
