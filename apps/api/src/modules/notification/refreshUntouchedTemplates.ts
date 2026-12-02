// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { templates } from '@adatechnology/notification-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

export type TemplateDefault = { readonly key: string; readonly channel: string; readonly locale: string; readonly body: string };

type StoredTemplate = { readonly id: string; readonly key: string; readonly channel: string; readonly locale: string; readonly version: number; readonly body: string };

function slotOf(template: { readonly key: string; readonly channel: string; readonly locale: string }): string {
  return `${template.key}|${template.channel}|${template.locale}`;
}

// The seed copy (version 1, never edited) of a text follows the product default; any edit in the panel creates a
// later version and is never touched. Without this, a new default reaches only companies created after it.
export function selectStaleSeeds(params: { readonly stored: readonly StoredTemplate[]; readonly defaults: readonly TemplateDefault[] }): readonly { readonly id: string; readonly body: string }[] {
  const edited = new Set(params.stored.filter((row) => row.version > 1).map(slotOf));
  const defaults = new Map(params.defaults.map((item) => [slotOf(item), item.body]));
  return params.stored.flatMap((row) => {
    const body = defaults.get(slotOf(row));
    if (row.version !== 1 || edited.has(slotOf(row)) || body === undefined || body === row.body) return [];
    return [{ id: row.id, body }];
  });
}

export async function refreshUntouchedTemplates(params: { readonly database: Database; readonly tenantId: string; readonly defaults: readonly TemplateDefault[] }): Promise<number> {
  const stored = await params.database
    .select({ id: templates.id, key: templates.key, channel: templates.channel, locale: templates.locale, version: templates.version, body: templates.body })
    .from(templates)
    .where(eq(templates.companyId, params.tenantId));
  const stale = selectStaleSeeds({ stored, defaults: params.defaults });
  if (stale.length === 0) return 0;
  await params.database.transaction(async (transaction) => {
    await Promise.all(stale.map((item) => transaction.update(templates).set({ body: item.body, updatedAt: new Date() }).where(and(eq(templates.id, item.id), eq(templates.companyId, params.tenantId), eq(templates.version, 1)))));
  });
  return stale.length;
}
