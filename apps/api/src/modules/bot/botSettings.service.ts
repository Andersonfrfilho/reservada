// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, gte, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { botMenuOptions, faqEntries } from '@/infra/database/schema';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';

import type { BotFaqEntry, BotMenuOption } from './shared/bot.types';
import type { MenuOptionAction } from './shared/menuActions.constant';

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

// Panel staff, or no one (`actorId` undefined) when a company pack is imported: the audit then records the system.
export type BotActorParams = { readonly tenantId: string; readonly actorId: string | undefined; readonly ip: string };

type TenantItem = { readonly tenantId: string; readonly id: string };
type TenantQuery = { readonly executor?: DatabaseExecutor; readonly tenantId: string; readonly onlyActive?: boolean };

export class BotSettingsService {
  constructor(private readonly database: Database) {}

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

  // Idempotent, by action: adds only the options the tenant lacks, pushing the ones at or after its position down by one.
  async ensureMenuOptions(params: { readonly tenantId: string; readonly options: readonly MenuOptionInput[] }): Promise<{ created: number }> {
    return this.database.transaction(async (transaction) => {
      let created = 0;
      for (const option of [...params.options].sort((first, second) => first.position - second.position)) {
        const [existing] = await transaction.select({ id: botMenuOptions.id }).from(botMenuOptions)
          .where(and(eq(botMenuOptions.tenantId, params.tenantId), eq(botMenuOptions.action, option.action)));
        if (existing) continue;
        await transaction.update(botMenuOptions).set({ position: sql`${botMenuOptions.position} + 1` })
          .where(and(eq(botMenuOptions.tenantId, params.tenantId), gte(botMenuOptions.position, option.position)));
        await transaction.insert(botMenuOptions).values({ tenantId: params.tenantId, ...option });
        created += 1;
      }
      return { created };
    });
  }

  async createMenuOption(params: { readonly tenantId: string; readonly option: MenuOptionInput }): Promise<void> {
    await this.database.insert(botMenuOptions).values({ tenantId: params.tenantId, ...params.option });
  }

  async updateMenuOption(params: TenantItem & { readonly option: MenuOptionInput }): Promise<void> {
    await this.database.update(botMenuOptions).set(params.option)
      .where(and(eq(botMenuOptions.tenantId, params.tenantId), eq(botMenuOptions.id, params.id)));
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

  async createFaq(params: BotActorParams & { readonly input: FaqInput }): Promise<FaqView> {
    const [row] = await this.database.insert(faqEntries).values({ tenantId: params.tenantId, ...cleanFaq(params.input) }).returning();
    if (!row) throw new NotFoundError('Pergunta frequente');
    await this.audit({ ...params, metadata: { faq: 'created' } });
    return toFaqView(row);
  }

  async updateFaq(params: BotActorParams & TenantItem & { readonly input: FaqInput }): Promise<FaqView> {
    const [row] = await this.database.update(faqEntries).set(cleanFaq(params.input))
      .where(and(eq(faqEntries.tenantId, params.tenantId), eq(faqEntries.id, params.id))).returning();
    if (!row) throw new NotFoundError('Pergunta frequente');
    await this.audit({ ...params, metadata: { faq: 'updated' } });
    return toFaqView(row);
  }

  async removeFaq(params: BotActorParams & TenantItem): Promise<void> {
    const deleted = await this.database.delete(faqEntries)
      .where(and(eq(faqEntries.tenantId, params.tenantId), eq(faqEntries.id, params.id))).returning({ id: faqEntries.id });
    if (deleted.length === 0) throw new NotFoundError('Pergunta frequente');
    await this.audit({ ...params, metadata: { faq: 'removed' } });
  }

  private async audit(params: BotActorParams & { readonly metadata: Record<string, unknown> }): Promise<void> {
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.BOT_SETTINGS_CHANGED, metadata: params.metadata,
      ...(params.actorId ? {} : { actorKind: AUDIT_ACTOR.SYSTEM }),
    });
  }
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
