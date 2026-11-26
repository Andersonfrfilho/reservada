// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { tenants, type Announcement, type BusinessHoursEntry, type SiteSettings } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';
import { readLocalClock } from '@/shared/time/dates';

export type Tenant = typeof tenants.$inferSelect;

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

  async getBusinessHours(tenantId: string): Promise<BusinessHoursEntry[]> {
    return (await this.findById(tenantId)).businessHours;
  }

  async updateBusinessHours(params: ActorParams & { readonly entries: BusinessHoursEntry[] }): Promise<BusinessHoursEntry[]> {
    const entries = [...params.entries].sort((left, right) => left.weekday - right.weekday);
    await this.database.update(tenants).set({ businessHours: entries, updatedAt: new Date() }).where(eq(tenants.id, params.tenantId));
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.BUSINESS_HOURS_CHANGED,
    });
    return entries;
  }

  async getSiteSettings(tenantId: string): Promise<SiteSettings> {
    return (await this.findById(tenantId)).siteSettings;
  }

  // The form never carries the company's media (brand, photos): they have their own routes and survive a form save.
  async updateSiteSettings(params: ActorParams & { readonly settings: SiteSettings }): Promise<SiteSettings> {
    const { brand } = await this.getSiteSettings(params.tenantId);
    const settings: SiteSettings = { ...params.settings, ...(brand ? { brand } : {}) };
    await this.saveSiteSettings({ ...params, settings });
    return settings;
  }

  async patchSiteSettings(params: ActorParams & { readonly patch: Partial<SiteSettings> }): Promise<SiteSettings> {
    const settings: SiteSettings = { ...(await this.getSiteSettings(params.tenantId)), ...params.patch };
    await this.saveSiteSettings({ ...params, settings });
    return settings;
  }

  private async saveSiteSettings(params: ActorParams & { readonly settings: SiteSettings }): Promise<void> {
    await this.database.update(tenants).set({ siteSettings: params.settings, updatedAt: new Date() }).where(eq(tenants.id, params.tenantId));
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.SITE_SETTINGS_CHANGED,
    });
  }
}

export function activeAnnouncement(params: { readonly tenant: Tenant; readonly now: Date }): Announcement | null {
  const { announcement } = params.tenant.siteSettings;
  if (!announcement.isEnabled) return null;
  const today = readLocalClock({ now: params.now, timezone: params.tenant.timezone }).date;
  if (announcement.startsOn && today < announcement.startsOn) return null;
  if (announcement.endsOn && today > announcement.endsOn) return null;
  return announcement;
}
