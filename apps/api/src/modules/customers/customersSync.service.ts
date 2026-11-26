// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CustomerModule } from '@adatechnology/customer-module';
import { customers } from '@adatechnology/customer-module/schema';
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { and, eq, isNull, or, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { contacts, guestAccounts, reservations } from '@/infra/database/schema';
import { createLogger } from '@/shared/logging/logger';
import { describeError } from '@/shared/errors/describeError';
import { canonicalPhone } from '@/shared/text/formatters';

const logger = createLogger('customers.sync');
const BATCH_SIZE = 25;
const MINIMUM_PHONE_DIGITS = 8;
const MAXIMUM_PHONE_DIGITS = 15;
const TEST_CONTACT_PREFIX = '0';

export type CustomerIdentity = { readonly phone: string; readonly name?: string | undefined; readonly email?: string | undefined };
export type BackfillResult = { readonly identities: number; readonly created: number; readonly linked: number };

// Simulator contacts start with 0 and are not people; everything else is stored as the canonical WhatsApp number.
export function toCustomerPhone(raw: string): string | undefined {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < MINIMUM_PHONE_DIGITS || digits.length > MAXIMUM_PHONE_DIGITS || digits.startsWith(TEST_CONTACT_PREFIX)) return undefined;
  return canonicalPhone(digits.length <= 11 ? `55${digits}` : digits);
}

// Where the same person is registered more than once, the account the guest created wins over the name a reservation typed.
function mergeIdentity(current: CustomerIdentity | undefined, next: CustomerIdentity): CustomerIdentity {
  if (!current) return next;
  return { phone: current.phone, name: current.name ?? next.name, email: current.email ?? next.email };
}

export class CustomersSyncService {
  constructor(private readonly database: Database, private readonly customersModule: CustomerModule) {}

  // Finds or creates the customer of a phone, by the WhatsApp phone the module indexes; never overwrites what staff typed.
  async link(params: { readonly tenantId: string } & CustomerIdentity): Promise<{ readonly id: string; readonly isNew: boolean } | undefined> {
    const phone = toCustomerPhone(params.phone);
    if (!phone) return undefined;
    const existing = await this.customersModule.repositories.customers.findByWhatsAppPhone({ companyId: params.tenantId, number: phone });
    const row = existing ?? await this.customersModule.useCases.upsertByPhone.execute({ companyId: params.tenantId, number: phone, ...(params.name ? { name: params.name } : {}) });
    await this.fillMissing({ customerId: row.id, tenantId: params.tenantId, name: params.name, email: params.email });
    return { id: row.id, isNew: !existing };
  }

  // Best effort for the hot paths (message received, reservation, sign-up): a failed link must never fail the contact's request.
  linkQuietly(params: { readonly tenantId: string } & CustomerIdentity): void {
    this.link(params).catch((error: unknown) => logger.warn('customer link failed', { error: describeError(error) }));
  }

  async backfill(tenantId: string): Promise<BackfillResult> {
    const identities = await this.collectIdentities(tenantId);
    let created = 0;
    for (let start = 0; start < identities.length; start += BATCH_SIZE) {
      const batch = identities.slice(start, start + BATCH_SIZE);
      const results = await Promise.allSettled(batch.map((identity) => this.link({ tenantId, ...identity })));
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value?.isNew) created += 1;
        if (result.status === 'rejected') logger.warn('customer backfill skipped a phone', { error: describeError(result.reason) });
      }
    }
    return { identities: identities.length, created, linked: identities.length - created };
  }

  private async fillMissing(params: { readonly customerId: string; readonly tenantId: string; readonly name?: string | undefined; readonly email?: string | undefined }): Promise<void> {
    const name = params.name?.trim();
    const email = params.email?.trim().toLowerCase();
    if (name) {
      await this.database.update(customers).set({ name, updatedAt: new Date() })
        .where(and(eq(customers.id, params.customerId), eq(customers.companyId, params.tenantId), or(isNull(customers.name), eq(customers.name, ''))));
    }
    if (email) {
      await this.database.update(customers).set({ email, updatedAt: new Date() })
        .where(and(eq(customers.id, params.customerId), eq(customers.companyId, params.tenantId), or(isNull(customers.email), eq(customers.email, ''))));
    }
  }

  private async collectIdentities(tenantId: string): Promise<CustomerIdentity[]> {
    const [accounts, reserved, contactRows, conversations] = await Promise.all([
      this.database.select({ phone: guestAccounts.phone, name: guestAccounts.name, email: guestAccounts.email }).from(guestAccounts).where(eq(guestAccounts.tenantId, tenantId)),
      this.database.select({ phone: reservations.guestPhone, name: reservations.guestName, email: reservations.guestEmail, createdAt: reservations.createdAt })
        .from(reservations).where(eq(reservations.tenantId, tenantId)).orderBy(sql`${reservations.createdAt} desc`),
      this.database.select({ phone: contacts.phone, name: contacts.name }).from(contacts).where(eq(contacts.tenantId, tenantId)),
      this.database.select({ phone: sessions.whatsappNumber }).from(sessions).where(eq(sessions.companyId, tenantId)),
    ]);
    const byPhone = new Map<string, CustomerIdentity>();
    const sources: { phone: string; name?: string | null; email?: string | null }[] = [...accounts, ...reserved, ...contactRows, ...conversations];
    for (const source of sources) {
      const phone = toCustomerPhone(source.phone);
      if (!phone) continue;
      byPhone.set(phone, mergeIdentity(byPhone.get(phone), { phone, name: source.name ?? undefined, email: source.email ?? undefined }));
    }
    return [...byPhone.values()];
  }
}
