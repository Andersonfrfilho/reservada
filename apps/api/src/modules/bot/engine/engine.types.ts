// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessHoursEntry } from '@/infra/database/schema';

import type { BotTextKey } from '../shared/botTexts.constant';
import type { MenuOptionAction } from '../shared/menuActions.constant';

export type ChoiceOption = {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
};

export type OutgoingMessage =
  | { readonly kind: 'text'; readonly body: string }
  | { readonly kind: 'buttons'; readonly body: string; readonly options: readonly ChoiceOption[] }
  | { readonly kind: 'list'; readonly body: string; readonly buttonText: string; readonly options: readonly ChoiceOption[] };

export type InboundInput =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'reply'; readonly replyId: string; readonly title: string }
  | { readonly kind: 'unsupported' };

export type ConversationData = Record<string, unknown>;

export type BotMenuOption = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly action: MenuOptionAction;
  readonly replyText: string;
};

export type BotPackage = {
  readonly id: string;
  readonly category: 'lodging' | 'event';
  readonly name: string;
  readonly priceCents: number | null;
  readonly priceNote: string;
  readonly includes: string;
  readonly capacity: string;
  readonly notes: string;
};

export type BotMenuItem = {
  readonly id: string;
  readonly category: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number;
  readonly weekdays: readonly number[];
  readonly serveFrom: string | null;
  readonly serveUntil: string | null;
};

export type BotFaqEntry = {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly keywords: readonly string[];
};

export type CreateReservationRequest = {
  readonly kind: 'lodging' | 'event';
  readonly packageId: string | null;
  readonly guestName: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly notes: string;
};

export type CreateOrderRequest = {
  readonly customerName: string;
  readonly scheduledFor: string;
  readonly scheduledTime: string;
  readonly people: number;
  readonly notes: string;
  readonly items: readonly { readonly menuItemId: string; readonly quantity: number }[];
};

export type BotPorts = {
  readonly listPackages: (category: 'lodging' | 'event') => Promise<BotPackage[]>;
  readonly listMenuItems: () => Promise<BotMenuItem[]>;
  readonly listFaq: () => Promise<BotFaqEntry[]>;
  readonly createReservation: (request: CreateReservationRequest) => Promise<{ code: string }>;
  readonly createOrder: (request: CreateOrderRequest) => Promise<{ code: string; totalCents: number }>;
};

export type BotContext = {
  readonly tenantName: string;
  readonly timezone: string;
  readonly businessHours: readonly BusinessHoursEntry[];
  readonly now: Date;
  readonly texts: Readonly<Record<BotTextKey, string>>;
  readonly menuOptions: readonly BotMenuOption[];
  readonly contactName: string | undefined;
  readonly isFirstContact: boolean;
  readonly ports: BotPorts;
};

export const CONVERSATION_MODE = { BOT: 'bot', WAITING_HUMAN: 'waiting_human', HUMAN: 'human' } as const;
export type ConversationMode = (typeof CONVERSATION_MODE)[keyof typeof CONVERSATION_MODE];

export type StepResult = {
  readonly replies: readonly OutgoingMessage[];
  readonly state: string;
  readonly data: ConversationData;
  readonly mode?: ConversationMode;
  readonly handoffReason?: string;
};

export type StepParams = {
  readonly input: InboundInput;
  readonly state: string;
  readonly data: ConversationData;
  readonly context: BotContext;
};
