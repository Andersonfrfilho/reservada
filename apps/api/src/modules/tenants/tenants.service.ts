// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { tenants, type Announcement, type BusinessException, type BusinessHoursEntry, type SiteSettings, type AboutPage } from '@/infra/database/schema';
import { withAudioId } from '@/modules/media/ambientAudio';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit, type AuditAction } from '@/modules/staff/shared/audit';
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

  // The form never carries the company's media (brand, photos): they have their own routes and survive a form save.
  async updateSiteSettings(params: ActorParams & { readonly settings: SiteSettings }): Promise<SiteSettings> {
    return this.mutateSiteSettings({
      ...params,
      // A body without `about` (older panels, other clients) keeps the stored page; the Site form sends it.
      mutate: async ({ brand, theme, themePresets, isThemeTesterEnabled, heroPhotoIds, galleryPhotoIds, restaurantPhotoIds, reviewUrl, about, menuNotice, legalPages, ambientSound, assistant, onCallContact, flowTimeoutMinutes, flowTimeoutClosingEnabled, welcomeSurprise, guestNotifications }) => ({
        ...(ambientSound?.audioId ? withAudioId({ settings: params.settings, audioId: ambientSound.audioId }) : params.settings), ...(assistant && !params.settings.assistant ? { assistant } : {}), ...(onCallContact && !params.settings.onCallContact ? { onCallContact } : {}), ...(flowTimeoutMinutes !== undefined && params.settings.flowTimeoutMinutes === undefined ? { flowTimeoutMinutes } : {}), ...(flowTimeoutClosingEnabled !== undefined && params.settings.flowTimeoutClosingEnabled === undefined ? { flowTimeoutClosingEnabled } : {}), ...(legalPages ? { legalPages } : {}), ...(welcomeSurprise ? { welcomeSurprise } : {}), ...(guestNotifications ? { guestNotifications } : {}), ...(reviewUrl ? { reviewUrl } : {}), ...(about && !params.settings.about ? { about } : {}), ...(menuNotice && !params.settings.menuNotice ? { menuNotice } : {}), ...(themePresets && !params.settings.themePresets ? { themePresets } : {}), ...(isThemeTesterEnabled !== undefined && params.settings.isThemeTesterEnabled === undefined ? { isThemeTesterEnabled } : {}), ...(brand ? { brand } : {}), ...(theme ? { theme } : {}), ...(heroPhotoIds ? { heroPhotoIds } : {}), ...(galleryPhotoIds ? { galleryPhotoIds } : {}), ...(restaurantPhotoIds ? { restaurantPhotoIds } : {}),
      }),
    });
  }

  async updateAboutPage(params: ActorParams & { readonly about: AboutPage }): Promise<SiteSettings> {
    return this.mutateSiteSettings({ ...params, mutate: async (current) => ({ ...current, about: params.about }) });
  }

  // Applies a company pack: the form-like fields replace the stored ones, the media ids (brand, photos) stay as they are.
  async importProfile(params: {
    readonly tenantId: string; readonly name: string; readonly timezone: string;
    readonly businessHours: BusinessHoursEntry[]; readonly siteSettings: SiteSettings;
  }): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const [row] = await transaction.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, params.tenantId)).for('update');
      if (!row) throw new NotFoundError('Estabelecimento');
      const { brand, theme, themePresets, isThemeTesterEnabled, heroPhotoIds, galleryPhotoIds, restaurantPhotoIds, reviewUrl, about, legalPages, ambientSound, assistant, onCallContact, flowTimeoutMinutes, flowTimeoutClosingEnabled, welcomeSurprise, guestNotifications } = row.siteSettings;
      const siteSettings = { ...(ambientSound?.audioId ? withAudioId({ settings: params.siteSettings, audioId: ambientSound.audioId }) : params.siteSettings), ...(assistant && !params.siteSettings.assistant ? { assistant } : {}), ...(onCallContact && !params.siteSettings.onCallContact ? { onCallContact } : {}), ...(flowTimeoutMinutes !== undefined && params.siteSettings.flowTimeoutMinutes === undefined ? { flowTimeoutMinutes } : {}), ...(flowTimeoutClosingEnabled !== undefined && params.siteSettings.flowTimeoutClosingEnabled === undefined ? { flowTimeoutClosingEnabled } : {}), ...(legalPages ? { legalPages } : {}), ...(welcomeSurprise ? { welcomeSurprise } : {}), ...(guestNotifications ? { guestNotifications } : {}), ...(reviewUrl && !params.siteSettings.reviewUrl ? { reviewUrl } : {}), ...(about && !params.siteSettings.about ? { about } : {}), ...(themePresets && !params.siteSettings.themePresets ? { themePresets } : {}), ...(isThemeTesterEnabled !== undefined && params.siteSettings.isThemeTesterEnabled === undefined ? { isThemeTesterEnabled } : {}), ...(brand ? { brand } : {}), ...(theme ? { theme } : {}), ...(heroPhotoIds ? { heroPhotoIds } : {}), ...(galleryPhotoIds ? { galleryPhotoIds } : {}), ...(restaurantPhotoIds ? { restaurantPhotoIds } : {}) };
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
  }): Promise<SiteSettings> {
    return this.database.transaction(async (transaction) => {
      const [row] = await transaction.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, params.tenantId)).for('update');
      if (!row) throw new NotFoundError('Estabelecimento');
      const settings = await params.mutate(row.siteSettings, transaction);
      await transaction.update(tenants).set({ siteSettings: settings, updatedAt: new Date() }).where(eq(tenants.id, params.tenantId));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: params.auditAction ?? AUDIT_ACTION.SITE_SETTINGS_CHANGED,
        ...(params.actorId ? {} : { actorKind: AUDIT_ACTOR.SYSTEM }),
      });
      return settings;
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
