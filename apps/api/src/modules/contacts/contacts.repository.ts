// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, sql } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { contacts } from '@/infra/database/schema';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { parseSiteLocale, type SiteLocale } from '@/shared/i18n/siteLocales';
import { normalizePhone } from '@/shared/text/formatters';

export type ContactRow = typeof contacts.$inferSelect;

export function localeOfContact(contact: Pick<ContactRow, 'locale'>): SiteLocale | undefined {
  return parseSiteLocale(contact.locale);
}

export type UpsertContactParams = {
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly phone: string;
  readonly name?: string | undefined;
  readonly isInternationalDigits?: boolean;
};

export class ContactsRepository {
  // Set by the composition root: keeps the customer registry in step with every phone that reaches the product.
  onUpserted: ((contact: ContactRow) => void) | undefined;

  async upsert(params: UpsertContactParams): Promise<ContactRow> {
    const phone = params.isInternationalDigits && /^\d{8,15}$/.test(params.phone) ? params.phone : normalizePhone(params.phone);
    if (!phone) throw new ValidationError('Telefone inválido. Use DDD + número, ex.: (00) 99999-0000');
    const name = params.name?.trim() || null;
    const [row] = await params.executor.insert(contacts).values({ tenantId: params.tenantId, phone, name })
      .onConflictDoUpdate({
        target: [contacts.tenantId, contacts.phone],
        set: { name: sql`COALESCE(${contacts.name}, EXCLUDED.name)` },
      })
      .returning();
    if (!row) throw new NotFoundError('Contato');
    this.onUpserted?.(row);
    return row;
  }

  // The language the contact chose or was recognized in; null = undecided (Portuguese).
  async setLocale(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly phone: string; readonly locale: SiteLocale }): Promise<void> {
    await params.executor.update(contacts).set({ locale: params.locale })
      .where(and(eq(contacts.tenantId, params.tenantId), eq(contacts.phone, params.phone)));
  }

  async findName(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly phone: string }): Promise<string | undefined> {
    const [row] = await params.executor.select({ name: contacts.name }).from(contacts)
      .where(and(eq(contacts.tenantId, params.tenantId), eq(contacts.phone, params.phone)));
    return row?.name ?? undefined;
  }
}
