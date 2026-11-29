// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { entityTranslations } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { isTranslatedLocale, type SiteLocale, type TranslatedSiteLocale } from '@/shared/i18n/siteLocales';
import { applyTranslation, sanitizeTranslatedFields, type TranslatableEntityType, type TranslatedFields } from '@/shared/i18n/translatableFields';

// What a public payload needs to translate itself: the fields of one entity in the requested language (undefined = Portuguese).
export type TranslationLookup = {
  readonly locale: SiteLocale;
  readonly fieldsOf: (entityType: TranslatableEntityType, entityKey: string) => TranslatedFields | undefined;
  readonly translate: <TEntity>(params: { readonly entityType: TranslatableEntityType; readonly entityKey: string; readonly entity: TEntity }) => TEntity;
};

export const PORTUGUESE_LOOKUP: TranslationLookup = { locale: 'pt-BR', fieldsOf: () => undefined, translate: ({ entity }) => entity };

export type StoredTranslation = {
  readonly entityType: TranslatableEntityType; readonly entityKey: string; readonly locale: TranslatedSiteLocale; readonly fields: TranslatedFields;
};

export type SaveTranslationParams = {
  readonly tenantId: string; readonly entityType: TranslatableEntityType; readonly entityKey: string; readonly locale: TranslatedSiteLocale;
  readonly fields: Readonly<Record<string, unknown>>; readonly actorId?: string | undefined; readonly ip?: string | undefined;
};

export type SaveTranslationResult = { readonly outcome: 'created' | 'updated' | 'unchanged' | 'removed'; readonly fields: TranslatedFields };

const lookupKey = (entityType: string, entityKey: string): string => `${entityType}:${entityKey}`;

function sameFields(first: TranslatedFields, second: TranslatedFields): boolean {
  return JSON.stringify(Object.entries(first).sort()) === JSON.stringify(Object.entries(second).sort());
}

// The company's own texts in other languages (one row per entity and language, Portuguese stays in the entity).
export class TranslationsService {
  constructor(private readonly database: Database) {}

  async lookup(params: { readonly tenantId: string; readonly locale: SiteLocale }): Promise<TranslationLookup> {
    const { locale } = params;
    if (!isTranslatedLocale(locale)) return PORTUGUESE_LOOKUP;
    const rows = await this.database.select().from(entityTranslations)
      .where(and(eq(entityTranslations.tenantId, params.tenantId), eq(entityTranslations.locale, locale)));
    const byKey = new Map(rows.map((row) => [lookupKey(row.entityType, row.entityKey), row.fields as TranslatedFields]));
    const fieldsOf = (entityType: TranslatableEntityType, entityKey: string): TranslatedFields | undefined => byKey.get(lookupKey(entityType, entityKey));
    return {
      locale, fieldsOf,
      translate: ({ entityType, entityKey, entity }) => applyTranslation({ entityType, entity, fields: fieldsOf(entityType, entityKey) }),
    };
  }

  async listAll(tenantId: string): Promise<StoredTranslation[]> {
    const rows = await this.database.select().from(entityTranslations).where(eq(entityTranslations.tenantId, tenantId));
    return rows.flatMap((row) => (isTranslatedLocale(row.locale)
      ? [{ entityType: row.entityType as TranslatableEntityType, entityKey: row.entityKey, locale: row.locale, fields: row.fields as TranslatedFields }]
      : []));
  }

  // Replaces the entity's texts in one language (only known text paths are kept); nothing left = the row goes away.
  async save(params: SaveTranslationParams): Promise<SaveTranslationResult> {
    const fields = sanitizeTranslatedFields({ entityType: params.entityType, fields: params.fields });
    return this.database.transaction(async (transaction) => {
      const where = and(eq(entityTranslations.tenantId, params.tenantId), eq(entityTranslations.entityType, params.entityType),
        eq(entityTranslations.entityKey, params.entityKey), eq(entityTranslations.locale, params.locale));
      const [current] = await transaction.select().from(entityTranslations).where(where).limit(1);
      const isEmpty = Object.keys(fields).length === 0;
      if (current !== undefined && sameFields(current.fields as TranslatedFields, fields)) return { outcome: 'unchanged', fields };
      if (current === undefined && isEmpty) return { outcome: 'unchanged', fields };
      if (isEmpty) await transaction.delete(entityTranslations).where(where);
      else await transaction.insert(entityTranslations).values({ tenantId: params.tenantId, entityType: params.entityType, entityKey: params.entityKey, locale: params.locale, fields })
        .onConflictDoUpdate({ target: [entityTranslations.tenantId, entityTranslations.entityType, entityTranslations.entityKey, entityTranslations.locale], set: { fields, updatedAt: sql`now()` } });
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, action: AUDIT_ACTION.SITE_TRANSLATIONS_CHANGED,
        targetKind: params.entityType, targetId: params.entityKey, ip: params.ip, metadata: { locale: params.locale, fieldCount: Object.keys(fields).length },
      });
      return { outcome: isEmpty ? 'removed' : current === undefined ? 'created' : 'updated', fields };
    });
  }
}
