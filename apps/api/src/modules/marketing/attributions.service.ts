// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq, gte, inArray } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, contacts, marketingAttributions, reservations, whatsappConversationAttributions } from '@/infra/database/schema';

import { generateAttributionCode, normalizeAttributionCode } from './attributionCode';
import { ATTRIBUTION_CODE_MAXIMUM_TRIES, ATTRIBUTION_KIND, CONVERSATION_ATTRIBUTION_WINDOW_DAYS } from './marketing.constant';
import type { AttributionOrigin, SiteAttributionFields, MetaReferral } from './marketing.types';
import { buildOriginLabel } from './originLabel';

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;

export class AttributionsService {
  constructor(private readonly database: Database, private readonly generateCode: () => string = generateAttributionCode) {}

  // The code is unique per company; a collision (rare) just draws another.
  private async insertWithFreshCode(params: { readonly tenantId: string; readonly values: Omit<typeof marketingAttributions.$inferInsert, 'tenantId' | 'code'> }): Promise<{ readonly id: string; readonly code: string }> {
    for (let attempt = 0; attempt < ATTRIBUTION_CODE_MAXIMUM_TRIES; attempt += 1) {
      const code = this.generateCode();
      const [row] = await this.database.insert(marketingAttributions).values({ ...params.values, tenantId: params.tenantId, code }).onConflictDoNothing().returning({ id: marketingAttributions.id, code: marketingAttributions.code });
      if (row) return row;
    }
    throw new Error('attribution code space exhausted');
  }

  createFromSite(params: { readonly tenantId: string; readonly fields: SiteAttributionFields }): Promise<{ readonly id: string; readonly code: string }> {
    const { fields } = params;
    return this.insertWithFreshCode({
      tenantId: params.tenantId,
      values: {
        kind: ATTRIBUTION_KIND.SITE, utmSource: fields.utm_source, utmMedium: fields.utm_medium, utmCampaign: fields.utm_campaign, utmTerm: fields.utm_term, utmContent: fields.utm_content,
        gclid: fields.gclid, gbraid: fields.gbraid, wbraid: fields.wbraid, fbclid: fields.fbclid, landingPath: fields.landingPath,
      },
    });
  }

  // The same click id (a redelivered webhook, a second message) reuses the first attribution.
  async createFromReferral(params: { readonly tenantId: string; readonly referral: MetaReferral }): Promise<{ readonly id: string; readonly code: string }> {
    const { referral } = params;
    if (referral.ctwa_clid) {
      const [existing] = await this.database.select({ id: marketingAttributions.id, code: marketingAttributions.code }).from(marketingAttributions)
        .where(and(eq(marketingAttributions.tenantId, params.tenantId), eq(marketingAttributions.ctwaClid, referral.ctwa_clid)));
      if (existing) return existing;
    }
    return this.insertWithFreshCode({
      tenantId: params.tenantId,
      values: {
        kind: ATTRIBUTION_KIND.META_CTWA, ctwaClid: referral.ctwa_clid, referralSourceId: referral.source_id, referralSourceType: referral.source_type,
        referralSourceUrl: referral.source_url, referralHeadline: referral.headline,
      },
    });
  }

  async findIdByCode(params: { readonly tenantId: string; readonly code: string }): Promise<string | undefined> {
    const code = normalizeAttributionCode(params.code);
    if (code === undefined) return undefined;
    const [row] = await this.database.select({ id: marketingAttributions.id }).from(marketingAttributions).where(and(eq(marketingAttributions.tenantId, params.tenantId), eq(marketingAttributions.code, code)));
    return row?.id;
  }

  async linkConversation(params: { readonly tenantId: string; readonly sessionId: string | undefined; readonly phone: string; readonly attributionId: string }): Promise<void> {
    await this.database.insert(whatsappConversationAttributions)
      .values({ tenantId: params.tenantId, sessionId: params.sessionId ?? null, phone: params.phone, attributionId: params.attributionId }).onConflictDoNothing();
  }

  // The most recent link of this phone inside the window; none when the conversation never came from a tracked click.
  async latestForPhone(params: { readonly tenantId: string; readonly phone: string; readonly now?: Date }): Promise<string | undefined> {
    const since = new Date((params.now ?? new Date()).getTime() - CONVERSATION_ATTRIBUTION_WINDOW_DAYS * DAY_MILLISECONDS);
    const [row] = await this.database.select({ attributionId: whatsappConversationAttributions.attributionId }).from(whatsappConversationAttributions)
      .where(and(eq(whatsappConversationAttributions.tenantId, params.tenantId), eq(whatsappConversationAttributions.phone, params.phone), gte(whatsappConversationAttributions.createdAt, since)))
      .orderBy(desc(whatsappConversationAttributions.createdAt)).limit(1);
    return row?.attributionId;
  }

  async resolveForOrder(params: { readonly tenantId: string; readonly contactId: string; readonly reservationId: string | undefined }): Promise<string | undefined> {
    if (params.reservationId) {
      const [reservation] = await this.database.select({ attributionId: reservations.attributionId }).from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
      if (reservation?.attributionId) return reservation.attributionId;
    }
    const [contact] = await this.database.select({ phone: contacts.phone }).from(contacts).where(and(eq(contacts.tenantId, params.tenantId), eq(contacts.id, params.contactId)));
    return contact === undefined ? undefined : this.latestForPhone({ tenantId: params.tenantId, phone: contact.phone });
  }

  async attachToReservation(params: { readonly tenantId: string; readonly reservationId: string; readonly attributionId: string }): Promise<void> {
    await this.database.update(reservations).set({ attributionId: params.attributionId }).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
  }

  async attachToOrder(params: { readonly tenantId: string; readonly orderId: string; readonly attributionId: string }): Promise<void> {
    await this.database.update(advanceOrders).set({ attributionId: params.attributionId }).where(and(eq(advanceOrders.tenantId, params.tenantId), eq(advanceOrders.id, params.orderId)));
  }

  async describeMany(ids: readonly string[]): Promise<Map<string, AttributionOrigin>> {
    const found = new Map<string, AttributionOrigin>();
    if (ids.length === 0) return found;
    const rows = await this.database.select().from(marketingAttributions).where(inArray(marketingAttributions.id, [...new Set(ids)]));
    for (const row of rows) found.set(row.id, buildOriginLabel(row));
    return found;
  }
}

