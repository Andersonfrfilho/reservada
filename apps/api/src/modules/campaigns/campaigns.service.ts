// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, count, eq, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { campaignLeads, couponCampaigns, tenants } from '@/infra/database/schema';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { buildOrderBy } from '@/shared/http/listQuery';
import { buildSearchCondition } from '@/shared/text/searchFilter';
import { formatPhone } from '@/shared/text/formatters';
import { readLocalClock } from '@/shared/time/dates';
import { timestampColumnInRange } from '@/shared/time/dateRangeQuery';

import { INVALID_COUPON_MESSAGE } from './campaign.constant';
import type {
  CampaignView, CaptureLeadParams, CaptureLeadResult, LeadView, ListLeadsParams, PublicCampaign, SaveCampaignParams, ValidCoupon,
} from './campaign.types';
import { generateCouponCode, isWithinWindow, normalizeCouponCode } from './couponCode';

type CampaignRow = typeof couponCampaigns.$inferSelect;
type LeadRow = typeof campaignLeads.$inferSelect;

export type LeadCapturedEvent = {
  readonly tenantId: string;
  readonly leadId: string;
  readonly lead: { readonly name: string | null; readonly phone: string; readonly email: string };
  readonly campaign: CampaignView;
};

const EMPTY_VIEW: CampaignView = {
  title: '', text: '', discountPercent: 10, validFrom: null, validTo: null, couponCode: '', isActive: false, isAutomatic: false, terms: '', leadTag: 'cupom-inauguracao', leadCount: 0,
};

function toView(row: CampaignRow, leadCount: number): CampaignView {
  return {
    title: row.title, text: row.text, discountPercent: row.discountPercent, validFrom: row.validFrom, validTo: row.validTo,
    couponCode: row.couponCode, isActive: row.isActive, isAutomatic: row.isAutomatic, terms: row.terms, leadTag: row.leadTag, leadCount,
  };
}

function toLeadView(row: LeadRow): LeadView {
  return {
    id: row.id, name: row.name, phone: row.phone, phoneFormatted: formatPhone(row.phone), email: row.emailKey,
    couponCode: row.couponCode, createdAt: row.createdAt.toISOString(),
  };
}

// Finds the coupon a booking typed: the campaign must be active, the code must match and today must be inside the window.
// Used by the reservation service, so a coupon is never trusted from the form: the percent comes from here.
export async function resolveCoupon(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly code: string; readonly now?: Date }): Promise<ValidCoupon> {
  const [found] = await params.executor.select({ campaign: couponCampaigns, timezone: tenants.timezone }).from(couponCampaigns)
    .innerJoin(tenants, eq(tenants.id, couponCampaigns.tenantId)).where(eq(couponCampaigns.tenantId, params.tenantId));
  const today = found ? readLocalClock({ now: params.now ?? new Date(), timezone: found.timezone }).date : '';
  const isValid = found !== undefined && found.campaign.isActive && found.campaign.couponCode === normalizeCouponCode(params.code)
    && isWithinWindow({ today, validFrom: found.campaign.validFrom, validTo: found.campaign.validTo });
  if (!isValid) throw new ValidationError(INVALID_COUPON_MESSAGE, { field: 'couponCode' });
  return { couponCode: found.campaign.couponCode, discountPercent: found.campaign.discountPercent };
}

// The campaign that applies by itself to a booking made today (flag on, active, inside the window); undefined otherwise.
export async function findAutomaticCoupon(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly now?: Date }): Promise<ValidCoupon | undefined> {
  const [found] = await params.executor.select({ campaign: couponCampaigns, timezone: tenants.timezone }).from(couponCampaigns)
    .innerJoin(tenants, eq(tenants.id, couponCampaigns.tenantId)).where(eq(couponCampaigns.tenantId, params.tenantId));
  if (!found?.campaign.isActive || !found.campaign.isAutomatic) return undefined;
  const today = readLocalClock({ now: params.now ?? new Date(), timezone: found.timezone }).date;
  if (!isWithinWindow({ today, validFrom: found.campaign.validFrom, validTo: found.campaign.validTo })) return undefined;
  return { couponCode: found.campaign.couponCode, discountPercent: found.campaign.discountPercent };
}

export class CampaignsService {
  // Plugged by the application: customer link, tag and the coupon e-mail (after the commit, never inside it).
  onLeadCaptured?: (event: LeadCapturedEvent) => Promise<void>;

  constructor(private readonly database: Database) {}

  async get(tenantId: string): Promise<CampaignView> {
    const [row] = await this.database.select().from(couponCampaigns).where(eq(couponCampaigns.tenantId, tenantId));
    if (!row) return EMPTY_VIEW;
    return toView(row, await this.countLeads(tenantId));
  }

  async save(params: SaveCampaignParams): Promise<CampaignView> {
    const { input } = params;
    const [existing] = await this.database.select({ couponCode: couponCampaigns.couponCode }).from(couponCampaigns).where(eq(couponCampaigns.tenantId, params.tenantId));
    const couponCode = normalizeCouponCode(input.couponCode) || existing?.couponCode || generateCouponCode();
    const values = { ...input, couponCode, leadTag: input.leadTag.trim(), updatedAt: new Date() };
    const [row] = await this.database.insert(couponCampaigns).values({ tenantId: params.tenantId, ...values })
      .onConflictDoUpdate({ target: couponCampaigns.tenantId, set: values }).returning();
    if (!row) throw new NotFoundError('Campanha');
    return toView(row, await this.countLeads(params.tenantId));
  }

  validateCoupon(params: { readonly tenantId: string; readonly code: string; readonly now?: Date }): Promise<ValidCoupon> {
    return resolveCoupon({ executor: this.database, ...params });
  }

  // The banner of the site; undefined while the campaign is off, not started or over.
  async findPublic(params: { readonly tenantId: string; readonly timezone: string; readonly now?: Date }): Promise<PublicCampaign | undefined> {
    const row = await this.findOpen(params);
    if (!row) return undefined;
    return { title: row.title, text: row.text, discountPercent: row.discountPercent, validFrom: row.validFrom, validTo: row.validTo, isAutomatic: row.isAutomatic, terms: row.terms };
  }

  // Stores the person (deduped by phone and by e-mail) and hands the follow-up (customer, tag, e-mail) to the application.
  async captureLead(params: CaptureLeadParams): Promise<CaptureLeadResult> {
    const row = await this.findOpen(params);
    if (!row) throw new ValidationError('Esta campanha não está disponível');
    const emailKey = params.lead.email.trim().toLowerCase();
    const [inserted] = await this.database.insert(campaignLeads).values({
      tenantId: params.tenantId, campaignId: row.id, name: params.lead.name, phone: params.lead.phone, emailKey, couponCode: row.couponCode,
    }).onConflictDoNothing().returning({ id: campaignLeads.id });
    const result = { couponCode: row.couponCode, discountPercent: row.discountPercent, validTo: row.validTo };
    if (!inserted) return { ...result, isNew: false, leadId: undefined };
    await this.onLeadCaptured?.({ tenantId: params.tenantId, leadId: inserted.id, lead: { ...params.lead, email: emailKey }, campaign: toView(row, 0) });
    return { ...result, isNew: true, leadId: inserted.id };
  }

  async linkCustomer(params: { readonly tenantId: string; readonly leadId: string; readonly customerId: string }): Promise<void> {
    await this.database.update(campaignLeads).set({ customerId: params.customerId })
      .where(and(eq(campaignLeads.id, params.leadId), eq(campaignLeads.tenantId, params.tenantId)));
  }

  async listLeads(params: ListLeadsParams): Promise<{ readonly items: LeadView[]; readonly total: number }> {
    const where = and(
      eq(campaignLeads.tenantId, params.tenantId),
      buildSearchCondition({ search: params.search, textColumns: [campaignLeads.name, campaignLeads.emailKey], phoneColumn: campaignLeads.phone }),
      ...timestampColumnInRange(campaignLeads.createdAt, { from: params.from, to: params.to }),
    );
    const orderBy = buildOrderBy({
      sortBy: params.sortBy, sortDirection: params.sortDirection,
      columns: { createdAt: campaignLeads.createdAt, name: campaignLeads.name, email: campaignLeads.emailKey },
      fallback: [sql`${campaignLeads.createdAt} DESC`, sql`${campaignLeads.id}`],
    });
    const [rows, [totals]] = await Promise.all([
      this.database.select().from(campaignLeads).where(where).orderBy(...orderBy).limit(params.perPage).offset((params.page - 1) * params.perPage),
      this.database.select({ total: count() }).from(campaignLeads).where(where),
    ]);
    return { items: rows.map(toLeadView), total: totals?.total ?? 0 };
  }

  private async countLeads(tenantId: string): Promise<number> {
    const [row] = await this.database.select({ total: count() }).from(campaignLeads).where(eq(campaignLeads.tenantId, tenantId));
    return row?.total ?? 0;
  }

  private async findOpen(params: { readonly tenantId: string; readonly timezone: string; readonly now?: Date | undefined }): Promise<CampaignRow | undefined> {
    const [row] = await this.database.select().from(couponCampaigns).where(eq(couponCampaigns.tenantId, params.tenantId));
    if (!row?.isActive) return undefined;
    const today = readLocalClock({ now: params.now ?? new Date(), timezone: params.timezone }).date;
    return isWithinWindow({ today, validFrom: row.validFrom, validTo: row.validTo }) ? row : undefined;
  }
}
