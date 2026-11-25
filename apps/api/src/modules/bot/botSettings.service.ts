// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { botMenuOptions, botTexts, faqEntries } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import type { BotFaqEntry, BotMenuOption } from './engine/engine.types';
import { BOT_TEXT_DEFINITIONS, BOT_TEXT_KEYS, isBotTextKey, type BotTextKey } from './shared/botTexts.constant';
import type { MenuOptionAction } from './shared/menuActions.constant';

export type BotTextView = {
  readonly key: BotTextKey;
  readonly label: string;
  readonly description: string;
  readonly body: string;
  readonly defaultBody: string;
  readonly isCustomized: boolean;
  readonly placeholders: readonly string[];
};

export type MenuOptionInput = {
  readonly title: string;
  readonly description: string;
  readonly action: MenuOptionAction;
  readonly replyText: string;
  readonly position: number;
  readonly isPaused: boolean;
};

export type MenuOptionView = MenuOptionInput & { readonly id: string };

export type FaqInput = {
  readonly question: string;
  readonly answer: string;
  readonly keywords: string[];
  readonly isActive: boolean;
  readonly position: number;
};

export type FaqView = FaqInput & { readonly id: string };

type TenantItem = { readonly tenantId: string; readonly id: string };
type TenantQuery = { readonly executor?: DatabaseExecutor; readonly tenantId: string; readonly onlyActive?: boolean };

export class BotSettingsService {
  constructor(private readonly database: Database) {}

  async loadTexts(params: TenantQuery): Promise<Record<BotTextKey, string>> {
    const rows = await (params.executor ?? this.database).select().from(botTexts).where(eq(botTexts.tenantId, params.tenantId));
    const custom = new Map(rows.map((row) => [row.key, row.body]));
    return Object.fromEntries(BOT_TEXT_KEYS.map((key) => [key, custom.get(key) ?? BOT_TEXT_DEFINITIONS[key].defaultBody])) as Record<BotTextKey, string>;
  }

  async listTexts(tenantId: string): Promise<BotTextView[]> {
    const rows = await this.database.select().from(botTexts).where(eq(botTexts.tenantId, tenantId));
    const custom = new Map(rows.map((row) => [row.key, row.body]));
    return BOT_TEXT_KEYS.map((key) => toTextView({ key, customBody: custom.get(key) }));
  }

  async updateText(params: ActorParams & { readonly key: string; readonly body: string }): Promise<BotTextView> {
    const key = requireTextKey(params.key);
    const body = params.body.trim();
    if (!body) throw new ValidationError('O texto não pode ficar vazio');
    await this.database.insert(botTexts).values({ tenantId: params.tenantId, key, body })
      .onConflictDoUpdate({ target: [botTexts.tenantId, botTexts.key], set: { body, updatedAt: new Date() } });
    await this.audit({ ...params, metadata: { text: key } });
    return toTextView({ key, customBody: body });
  }

  async restoreText(params: ActorParams & { readonly key: string }): Promise<BotTextView> {
    const key = requireTextKey(params.key);
    await this.database.delete(botTexts).where(and(eq(botTexts.tenantId, params.tenantId), eq(botTexts.key, key)));
    await this.audit({ ...params, metadata: { text: key, restored: true } });
    return toTextView({ key, customBody: undefined });
  }

  async listMenuOptions(params: TenantQuery): Promise<MenuOptionView[]> {
    const conditions = [eq(botMenuOptions.tenantId, params.tenantId)];
    if (params.onlyActive) conditions.push(eq(botMenuOptions.isPaused, false));
    const rows = await (params.executor ?? this.database).select().from(botMenuOptions).where(and(...conditions))
      .orderBy(asc(botMenuOptions.position), asc(botMenuOptions.createdAt));
    return rows.map(toMenuOptionView);
  }

  async activeMenuOptions(params: TenantQuery): Promise<BotMenuOption[]> {
    return this.listMenuOptions({ ...params, onlyActive: true });
  }

  async createMenuOption(params: ActorParams & { readonly input: MenuOptionInput }): Promise<MenuOptionView> {
    const [row] = await this.database.insert(botMenuOptions).values({ tenantId: params.tenantId, ...params.input }).returning();
    if (!row) throw new NotFoundError('Opção do menu');
    await this.audit({ ...params, metadata: { menuOption: 'created' } });
    return toMenuOptionView(row);
  }

  async updateMenuOption(params: ActorParams & TenantItem & { readonly input: MenuOptionInput }): Promise<MenuOptionView> {
    const [row] = await this.database.update(botMenuOptions).set(params.input)
      .where(and(eq(botMenuOptions.tenantId, params.tenantId), eq(botMenuOptions.id, params.id))).returning();
    if (!row) throw new NotFoundError('Opção do menu');
    await this.audit({ ...params, metadata: { menuOption: 'updated' } });
    return toMenuOptionView(row);
  }

  async removeMenuOption(params: ActorParams & TenantItem): Promise<void> {
    const deleted = await this.database.delete(botMenuOptions)
      .where(and(eq(botMenuOptions.tenantId, params.tenantId), eq(botMenuOptions.id, params.id))).returning({ id: botMenuOptions.id });
    if (deleted.length === 0) throw new NotFoundError('Opção do menu');
    await this.audit({ ...params, metadata: { menuOption: 'removed' } });
  }

  async listFaq(params: TenantQuery): Promise<FaqView[]> {
    const conditions = [eq(faqEntries.tenantId, params.tenantId)];
    if (params.onlyActive) conditions.push(eq(faqEntries.isActive, true));
    return (params.executor ?? this.database).select({
      id: faqEntries.id, question: faqEntries.question, answer: faqEntries.answer, keywords: faqEntries.keywords,
      isActive: faqEntries.isActive, position: faqEntries.position,
    }).from(faqEntries).where(and(...conditions)).orderBy(asc(faqEntries.position), asc(faqEntries.createdAt));
  }

  async activeFaq(params: TenantQuery): Promise<BotFaqEntry[]> {
    return this.listFaq({ ...params, onlyActive: true });
  }

  async createFaq(params: ActorParams & { readonly input: FaqInput }): Promise<FaqView> {
    const [row] = await this.database.insert(faqEntries).values({ tenantId: params.tenantId, ...cleanFaq(params.input) }).returning();
    if (!row) throw new NotFoundError('Pergunta frequente');
    await this.audit({ ...params, metadata: { faq: 'created' } });
    return toFaqView(row);
  }

  async updateFaq(params: ActorParams & TenantItem & { readonly input: FaqInput }): Promise<FaqView> {
    const [row] = await this.database.update(faqEntries).set(cleanFaq(params.input))
      .where(and(eq(faqEntries.tenantId, params.tenantId), eq(faqEntries.id, params.id))).returning();
    if (!row) throw new NotFoundError('Pergunta frequente');
    await this.audit({ ...params, metadata: { faq: 'updated' } });
    return toFaqView(row);
  }

  async removeFaq(params: ActorParams & TenantItem): Promise<void> {
    const deleted = await this.database.delete(faqEntries)
      .where(and(eq(faqEntries.tenantId, params.tenantId), eq(faqEntries.id, params.id))).returning({ id: faqEntries.id });
    if (deleted.length === 0) throw new NotFoundError('Pergunta frequente');
    await this.audit({ ...params, metadata: { faq: 'removed' } });
  }

  private async audit(params: ActorParams & { readonly metadata: Record<string, unknown> }): Promise<void> {
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.BOT_SETTINGS_CHANGED, metadata: params.metadata,
    });
  }
}

function requireTextKey(key: string): BotTextKey {
  if (!isBotTextKey(key)) throw new NotFoundError('Texto do robô');
  return key;
}

function toTextView(params: { readonly key: BotTextKey; readonly customBody: string | undefined }): BotTextView {
  const definition = BOT_TEXT_DEFINITIONS[params.key];
  return {
    key: params.key,
    label: definition.label,
    description: definition.description,
    body: params.customBody ?? definition.defaultBody,
    defaultBody: definition.defaultBody,
    isCustomized: params.customBody !== undefined,
    placeholders: definition.placeholders,
  };
}

function toMenuOptionView(row: typeof botMenuOptions.$inferSelect): MenuOptionView {
  return {
    id: row.id, title: row.title, description: row.description, action: row.action as MenuOptionAction,
    replyText: row.replyText, position: row.position, isPaused: row.isPaused,
  };
}

function toFaqView(row: typeof faqEntries.$inferSelect): FaqView {
  return { id: row.id, question: row.question, answer: row.answer, keywords: row.keywords, isActive: row.isActive, position: row.position };
}

function cleanFaq(input: FaqInput): FaqInput {
  const keywords = [...new Set(input.keywords.map((keyword) => keyword.trim().toLowerCase()).filter(Boolean))];
  return { ...input, question: input.question.trim(), answer: input.answer.trim(), keywords };
}
