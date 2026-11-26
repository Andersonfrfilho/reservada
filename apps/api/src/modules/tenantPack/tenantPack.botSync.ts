// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DuplicateSlugError } from '@adatechnology/content-contracts';

import type { FaqInput } from '@/modules/bot/botSettings.service';
import type { BotTextKey } from '@/modules/bot/shared/botTexts.constant';
import { TEMPLATE_CHANNEL, TEMPLATE_LOCALE, botTemplateKey } from '@/modules/notification/templates.constant';
import { ensureBotTemplates } from '@/modules/notification/notificationModule';

import { inSequence, tally, type SyncContext } from './tenantPack.types';

const IMPORT_ACTOR_IP = 'tenant-import';

export async function syncMenuOptions(context: SyncContext): Promise<void> {
  const { botSettings } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await botSettings.listMenuOptions({ tenantId }) : [];
  await inSequence(context.pack.tenant.menuOptions, async (option) => {
    const current = existing.find((item) => item.action === option.action);
    const isSame = current !== undefined && current.title === option.title && current.description === option.description
      && current.replyText === option.replyText && current.position === option.position && current.isPaused === option.isPaused;
    if (isSame) return tally(context, 'menuOptions', 'unchanged');
    tally(context, 'menuOptions', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    if (current) return botSettings.updateMenuOption({ tenantId, id: current.id, option });
    await botSettings.createMenuOption({ tenantId, option });
  });
}

function normalizeKeywords(keywords: readonly string[]): string[] {
  return [...new Set(keywords.map((keyword) => keyword.trim().toLowerCase()).filter(Boolean))];
}

// Questions are matched by their text.
export async function syncFaq(context: SyncContext): Promise<void> {
  const { botSettings } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await botSettings.listFaq({ tenantId }) : [];
  await inSequence(context.pack.faq, async (entry) => {
    const input: FaqInput = { ...entry, keywords: normalizeKeywords(entry.keywords) };
    const current = existing.find((item) => item.question === entry.question);
    const isSame = current !== undefined && current.answer === entry.answer && current.isActive === entry.isActive
      && current.position === entry.position && current.keywords.join() === input.keywords.join();
    if (isSame) return tally(context, 'faq', 'unchanged');
    tally(context, 'faq', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    const actor = { tenantId, actorId: undefined, ip: IMPORT_ACTOR_IP };
    if (current) await botSettings.updateFaq({ ...actor, id: current.id, input });
    else await botSettings.createFaq({ ...actor, input });
  });
}

// Quick replies are matched by shortcut.
export async function syncQuickReplies(context: SyncContext): Promise<void> {
  const { quickReplies } = context.services;
  const { tenantId } = context;
  const existing = tenantId ? await quickReplies.list.execute({ companyId: tenantId }) : [];
  await inSequence(context.pack.quickReplies, async (reply) => {
    const current = existing.find((item) => item.shortcut === reply.shortcut);
    const isSame = current !== undefined && current.title === reply.title && current.body === reply.body
      && (reply.sortOrder === undefined || current.sortOrder === reply.sortOrder);
    if (isSame) return tally(context, 'quickReplies', 'unchanged');
    tally(context, 'quickReplies', current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    if (current) await quickReplies.update.execute({ companyId: tenantId, id: current.id, ...reply });
    else await quickReplies.create.execute({ companyId: tenantId, ...reply });
  });
}

// Only the texts the pack edits are written; the others keep the product default.
export async function syncBotTexts(context: SyncContext): Promise<void> {
  const entries = Object.entries(context.pack.botTexts) as [BotTextKey, string][];
  if (entries.length === 0) return;
  const { notification } = context.services;
  const { tenantId } = context;
  if (tenantId && !context.isDryRun) await ensureBotTemplates({ notification, tenantId });
  const items = tenantId ? await notification.useCases.listTemplateEditorItems.execute({ companyId: tenantId }) : [];
  await inSequence(entries, async ([key, body]) => {
    const item = items.find((candidate) => candidate.key === botTemplateKey(key));
    if ((item?.current?.body ?? item?.defaultBody) === body) return tally(context, 'botTexts', 'unchanged');
    tally(context, 'botTexts', item?.current ? 'updated' : 'created');
    if (context.isDryRun || !tenantId) return;
    await notification.useCases.upsertTemplate.execute({ companyId: tenantId, key: botTemplateKey(key), channel: TEMPLATE_CHANNEL, locale: TEMPLATE_LOCALE, body, active: true });
  });
}

// The example post stays a draft; an existing post with the same slug is never overwritten.
export async function syncNewsPost(context: SyncContext): Promise<void> {
  const { newsPost } = context.pack.tenant;
  if (!newsPost) return;
  const { tenantId } = context;
  if (context.isDryRun || !tenantId) {
    tally(context, 'newsPost', tenantId ? 'unchanged' : 'created');
    return;
  }
  try {
    await context.services.content.useCases.createPost.execute({ companyId: tenantId, input: newsPost });
    tally(context, 'newsPost', 'created');
  } catch (error) {
    if (!(error instanceof DuplicateSlugError)) throw error;
    tally(context, 'newsPost', 'unchanged');
  }
}
