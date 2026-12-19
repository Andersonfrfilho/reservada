// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { entityTranslations } from '@/infra/database/schema/translations';
import { tenants, type Announcement, type BusinessException, type BusinessHoursEntry, type SiteSettings, type AboutPage } from '@/infra/database/schema';
import { withAudioId } from '@/modules/media/ambientAudio';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit, type AuditAction } from '@/modules/staff/shared/audit';
import { reconcileSegmentImages } from '@/modules/tenants/shared/siteSegments';
import { NotFoundError } from '@/shared/errors/AppError';
import { readLocalClock } from '@/shared/time/dates';

export type Tenant = typeof tenants.$inferSelect;

export type BusinessSchedule = { readonly entries: BusinessHoursEntry[]; readonly exceptions: BusinessException[] };

export type ActorParams = {
  readonly tenantId: string;
  readonly actorId: string;
  readonly ip: string;
};

export class TenantsService {
  constructor(private readonly database: Database) {}

  async create(params: { readonly slug: string; readonly name: string; readonly timezone: string; readonly businessHours: BusinessHoursEntry[]; readonly siteSettings: SiteSettings }): Promise<Tenant> {
    const [tenant] = await this.database.insert(tenants).values(params).returning();
    if (!tenant) throw new NotFoundError('Estabelecimento');
    return tenant;
  }

  async findBySlugOrUndefined(slug: string): Promise<Tenant | undefined> {
    const [tenant] = await this.database.select().from(tenants).where(eq(tenants.slug, slug));
    return tenant;
  }

  async findById(tenantId: string): Promise<Tenant> {
    const [tenant] = await this.database.select().from(tenants).where(eq(tenants.id, tenantId));
    if (!tenant) throw new NotFoundError('Estabelecimento');
    return tenant;
  }

  async findBySlug(slug: string): Promise<Tenant> {
    const [tenant] = await this.database.select().from(tenants).where(eq(tenants.slug, slug));
    if (!tenant) throw new NotFoundError('Estabelecimento');
    return tenant;
  }

  async getBusinessHours(tenantId: string): Promise<BusinessSchedule> {
    const tenant = await this.findById(tenantId);
    return { entries: tenant.businessHours, exceptions: tenant.businessExceptions };
  }

  // Exceptions are optional so an older client that only sends the weekly intervals keeps the ones already saved.
  async updateBusinessHours(params: ActorParams & { readonly entries: BusinessHoursEntry[]; readonly exceptions?: BusinessException[] | undefined }): Promise<BusinessSchedule> {
    const entries = [...params.entries].sort((left, right) => left.weekday - right.weekday || left.opensAt.localeCompare(right.opensAt));
    const exceptions = params.exceptions ? [...params.exceptions].sort((left, right) => left.date.localeCompare(right.date)) : undefined;
    const [row] = await this.database.update(tenants).set({ businessHours: entries, ...(exceptions ? { businessExceptions: exceptions } : {}), updatedAt: new Date() })
      .where(eq(tenants.id, params.tenantId)).returning({ businessExceptions: tenants.businessExceptions });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.BUSINESS_HOURS_CHANGED,
    });
    return { entries, exceptions: row?.businessExceptions ?? [] };
  }

  async getSiteSettings(tenantId: string): Promise<SiteSettings> {
    return (await this.findById(tenantId)).siteSettings;
  }

  // A save changes only the keys it sends; every other key (media, switches, anything the form does not know) keeps its stored value.
  async updateSiteSettings(params: ActorParams & { readonly settings: Partial<SiteSettings> }): Promise<SiteSettings> {
    return this.mutateSiteSettings({
      ...params,
      mutate: async (current, executor) => {
        if (!params.settings.segments) return mergeSiteSettings({ current, incoming: params.settings });
        const segments = await reconcileSegmentImages({ segments: params.settings.segments, stored: current.segments, tenantId: params.tenantId, executor });
        // A segment taken out of the list leaves no translation behind.
        const keptIds = new Set(segments.map((segment) => segment.id));
        const removedIds = (current.segments ?? []).filter((segment) => !keptIds.has(segment.id)).map((segment) => segment.id);
        if (removedIds.length > 0) await executor.delete(entityTranslations).where(and(eq(entityTranslations.tenantId, params.tenantId), eq(entityTranslations.entityType, 'segment'), inArray(entityTranslations.entityKey, removedIds)));
        return mergeSiteSettings({ current, incoming: { ...params.settings, segments } });
      },
    });
  }

  async updateAboutPage(params: ActorParams & { readonly about: AboutPage }): Promise<SiteSettings> {
    return this.mutateSiteSettings({ ...params, mutate: async (current) => ({ ...current, about: params.about }) });
  }

  // Applies a company pack: the keys it carries replace the stored ones, everything else (media ids, switches) stays as it is.
  async importProfile(params: {
    readonly tenantId: string; readonly name: string; readonly timezone: string;
    readonly businessHours: BusinessHoursEntry[]; readonly siteSettings: SiteSettings;
  }): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const [row] = await transaction.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, params.tenantId)).for('update');
      if (!row) throw new NotFoundError('Estabelecimento');
      const siteSettings = mergeSiteSettings({ current: row.siteSettings, incoming: params.siteSettings });
      await transaction.update(tenants).set({
        name: params.name, timezone: params.timezone, siteSettings, updatedAt: new Date(),
        businessHours: [...params.businessHours].sort((left, right) => left.weekday - right.weekday || left.opensAt.localeCompare(right.opensAt)),
      }).where(eq(tenants.id, params.tenantId));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.SITE_SETTINGS_CHANGED,
      });
    });
  }

  // Read-modify-write under a row lock: two simultaneous changes (e.g. two uploads) apply one after the other instead of overwriting each other.
  async mutateSiteSettings(params: Omit<ActorParams, 'actorId'> & {
    readonly actorId: string | undefined;
    readonly mutate: (current: SiteSettings, executor: DatabaseExecutor) => Promise<SiteSettings>;
    readonly auditAction?: AuditAction;
    // Extra audit metadata (e.g. before and after) built from the stored and the new settings.
    readonly describeChange?: (change: { readonly before: SiteSettings; readonly after: SiteSettings }) => Record<string, unknown>;
  }): Promise<SiteSettings> {
    return this.database.transaction(async (transaction) => {
      const [row] = await transaction.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, params.tenantId)).for('update');
      if (!row) throw new NotFoundError('Estabelecimento');
      const settings = await params.mutate(row.siteSettings, transaction);
      await transaction.update(tenants).set({ siteSettings: settings, updatedAt: new Date() }).where(eq(tenants.id, params.tenantId));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: params.auditAction ?? AUDIT_ACTION.SITE_SETTINGS_CHANGED,
        ...(params.actorId ? {} : { actorKind: AUDIT_ACTOR.SYSTEM }),
        ...(params.describeChange ? { metadata: params.describeChange({ before: row.siteSettings, after: settings }) } : {}),
      });
      return settings;
    });
  }
}

// The company's own audio track is a media id the form never carries: a sent `ambientSound` keeps the stored one.
function mergeSiteSettings(params: { readonly current: SiteSettings; readonly incoming: Partial<SiteSettings> }): SiteSettings {
  const merged: SiteSettings = { ...params.current, ...params.incoming };
  return params.incoming.ambientSound ? withAudioId({ settings: merged, audioId: params.current.ambientSound?.audioId }) : merged;
}

export function activeAnnouncement(params: { readonly tenant: Tenant; readonly now: Date }): Announcement | null {
  const { announcement } = params.tenant.siteSettings;
  if (!announcement.isEnabled) return null;
  const today = readLocalClock({ now: params.now, timezone: params.tenant.timezone }).date;
  if (announcement.startsOn && today < announcement.startsOn) return null;
  if (announcement.endsOn && today > announcement.endsOn) return null;
  return announcement;
}
