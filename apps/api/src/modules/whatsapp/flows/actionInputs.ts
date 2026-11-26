// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { isValidIsoDate } from '@/shared/time/dates';

import { MAXIMUM_GUESTS } from './botFlows.constant';

export const MAXIMUM_ORDER_QUANTITY = 50;
export const MAXIMUM_NAME_LENGTH = 120;
export const MAXIMUM_NOTES_LENGTH = 1000;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// What the conversation collected is the contact's input: the actions validate it again before writing anything.
const isoDate = z.string().refine(isValidIsoDate, 'invalid date');
const personName = z.string().trim().min(1).max(MAXIMUM_NAME_LENGTH);
const notes = z.string().trim().max(MAXIMUM_NOTES_LENGTH);

export const reservationRequestInputSchema = z.object({
  checkIn: isoDate,
  checkOut: isoDate.nullable(),
  guests: z.number().int().min(1).max(MAXIMUM_GUESTS),
  guestName: personName,
  notes,
});

export const advanceOrderInputSchema = z.object({
  scheduledFor: isoDate,
  scheduledTime: z.string().regex(TIME_PATTERN),
  people: z.number().int().min(1).max(MAXIMUM_GUESTS),
  customerName: personName,
  notes,
  lines: z.array(z.object({
    menuItemId: z.string().uuid(),
    quantity: z.number().int().min(1).max(MAXIMUM_ORDER_QUANTITY),
  })).min(1),
});
