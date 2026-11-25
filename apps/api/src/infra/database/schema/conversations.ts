// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { staffUsers } from './staff';
import { tenants } from './tenants';

export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    phone: varchar('phone', { length: 20 }).notNull(),
    name: varchar('name', { length: 120 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('contacts_tenant_phone_unique').on(table.tenantId, table.phone)],
);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    contactId: uuid('contact_id').notNull().references(() => contacts.id),
    mode: varchar('mode', { length: 20 }).notNull().default('bot'),
    state: varchar('state', { length: 60 }).notNull().default('start'),
    collectedData: jsonb('collected_data').$type<Record<string, unknown>>().notNull().default({}),
    assignedStaffId: uuid('assigned_staff_id').references(() => staffUsers.id),
    handoffRequestedAt: timestamp('handoff_requested_at', { withTimezone: true }),
    handoffReason: varchar('handoff_reason', { length: 40 }),
    lastInboundAt: timestamp('last_inbound_at', { withTimezone: true }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    unreadCount: integer('unread_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('conversations_contact_unique').on(table.contactId),
    index('conversations_tenant_last_message_idx').on(table.tenantId, table.lastMessageAt),
    check('conversations_mode_check', sql`${table.mode} IN ('bot', 'waiting_human', 'human')`),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    conversationId: uuid('conversation_id').notNull().references(() => conversations.id),
    direction: varchar('direction', { length: 10 }).notNull(),
    author: varchar('author', { length: 10 }).notNull(),
    staffId: uuid('staff_id').references(() => staffUsers.id),
    kind: varchar('kind', { length: 20 }).notNull(),
    body: text('body').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    waMessageId: varchar('wa_message_id', { length: 128 }),
    deliveryStatus: varchar('delivery_status', { length: 20 }),
    deliveryAttempts: integer('delivery_attempts').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('messages_conversation_created_idx').on(table.conversationId, table.createdAt),
    uniqueIndex('messages_wa_message_unique').on(table.waMessageId),
    check('messages_direction_check', sql`${table.direction} IN ('inbound', 'outbound')`),
    check('messages_author_check', sql`${table.author} IN ('contact', 'bot', 'staff')`),
  ],
);

export const inboundMessages = pgTable(
  'inbound_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    waMessageId: varchar('wa_message_id', { length: 128 }).notNull().unique(),
    phone: varchar('phone', { length: 20 }).notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    lastError: text('last_error'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('inbound_messages_pending_idx').on(table.processedAt, table.nextAttemptAt)],
);
