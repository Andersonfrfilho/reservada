// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import {
  CouponError, DISCOUNT_KIND, normalizeCouponCode, FIELD_REQUIREMENT, CODE_MODE, createCampaignSchema, updateCampaignSchema, cryptoRandomInt, generateCouponCode,
  type Campaign, type PublicCampaign as ModulePublicCampaign,
} from '@adatechnology/coupon-contracts';
import type { CouponModule } from '@adatechnology/coupon-module';

import { ValidationError } from '@/shared/errors/AppError';

import { CAMPAIGN_UNAVAILABLE_MESSAGE, COUPON_PROBE_ITEM, DEFAULT_CAMPAIGN_NAME, INVALID_COUPON_MESSAGE, LEAD_CONSENT_TEXT } from './campaign.constant';
import { toLocalDates, toModuleWindow } from './campaignWindow';

// What the site and the booking know about a campaign: the percent offer of the company, with dates as inclusive local days.
export type SiteCampaign = {
  readonly title: string;
  readonly text: string;
  readonly discountPercent: number;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly isAutomatic: boolean;
  readonly terms: string;
  // False for an automatic campaign: the discount needs no code, so the site has no contact to collect.
  readonly capturesLeads: boolean;
};

export type ValidCoupon = { readonly couponCode: string | null; readonly discountPercent: number };

export type PackCampaignInput = {
  readonly title: string;
  readonly text: string;
  readonly discountPercent: number;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly couponCode: string;
  readonly isActive: boolean;
  readonly isAutomatic: boolean;
  readonly terms: string;
};

export type PackCampaignView = Omit<PackCampaignInput, 'couponCode'>;

function toSiteCampaign(campaign: ModulePublicCampaign, timezone: string): SiteCampaign {
  return {
    title: campaign.title, text: campaign.text, discountPercent: campaign.discount.value, ...toLocalDates({ startsAt: campaign.startsAt, endsAt: campaign.endsAt, timezone }),
    isAutomatic: campaign.isAutomatic, terms: campaign.terms, capturesLeads: campaign.leadCapture.enabled,
  };
}

function toPackView(campaign: Campaign, timezone: string): PackCampaignView {
  return {
    title: campaign.title, text: campaign.text, discountPercent: campaign.discount.value, ...toLocalDates({ startsAt: campaign.startsAt, endsAt: campaign.endsAt, timezone }),
    isActive: campaign.isActive, isAutomatic: campaign.isAutomatic, terms: campaign.terms,
  };
}

function toValidationError(error: unknown): unknown {
  return error instanceof CouponError ? new ValidationError(CAMPAIGN_UNAVAILABLE_MESSAGE) : error;
}

// The app's view of the coupon module: the site and the booking keep their percent-and-dates vocabulary, the module keeps the data.
export class CampaignSiteService {
  constructor(private readonly coupons: CouponModule) {}

  // The campaign the site banner shows: open, a percent offer, preferring the one that collects contacts; undefined while none is open.
  async findPublic(params: { readonly tenantId: string; readonly timezone: string }): Promise<SiteCampaign | undefined> {
    const open = await this.listOpenPercent(params.tenantId);
    const chosen = open.find((campaign) => campaign.leadCapture.enabled) ?? open[0];
    return chosen ? toSiteCampaign(chosen, params.timezone) : undefined;
  }

  async captureLead(params: { readonly tenantId: string; readonly timezone: string; readonly lead: { readonly name: string | null; readonly phone: string; readonly email: string } }): Promise<ValidCoupon & { readonly validTo: string | null }> {
    const campaign = (await this.listOpenPercent(params.tenantId)).find((candidate) => candidate.leadCapture.enabled);
    if (!campaign) throw new ValidationError(CAMPAIGN_UNAVAILABLE_MESSAGE);
    const result = await this.coupons.useCases.captureLead.execute({
      companyId: params.tenantId, campaignId: campaign.id, input: { ...(params.lead.name ? { name: params.lead.name } : {}), phone: params.lead.phone, email: params.lead.email, consent: true },
    }).catch((error: unknown) => { throw toValidationError(error); });
    return { couponCode: result.couponCode ?? '', discountPercent: campaign.discount.value, validTo: toSiteCampaign(campaign, params.timezone).validTo };
  }

  // Finds the coupon a booking typed. The percent comes from the campaign, never from the form.
  async resolveCoupon(params: { readonly tenantId: string; readonly code: string }): Promise<ValidCoupon> {
    const validation = await this.coupons.useCases.validateCoupon.execute({ companyId: params.tenantId, code: normalizeCouponCode(params.code), items: [COUPON_PROBE_ITEM] });
    const discount = validation.campaign?.discount;
    if (!validation.valid || discount?.kind !== DISCOUNT_KIND.PERCENT || !validation.code) throw new ValidationError(INVALID_COUPON_MESSAGE, { field: 'couponCode' });
    return { couponCode: validation.code, discountPercent: discount.value };
  }

  // The campaign that applies by itself to a booking made now; undefined when none does.
  async findAutomatic(params: { readonly tenantId: string }): Promise<ValidCoupon | undefined> {
    const found = await this.coupons.useCases.findAutomatic.execute({ companyId: params.tenantId, items: [COUPON_PROBE_ITEM] });
    if (found?.campaign.discount.kind !== DISCOUNT_KIND.PERCENT) return undefined;
    const campaign = await this.coupons.useCases.getCampaign.execute({ companyId: params.tenantId, id: found.campaign.id });
    return { couponCode: campaign.fixedCode, discountPercent: found.campaign.discount.value };
  }

  // The pack manages the company's first campaign (oldest), like the single campaign it used to be.
  async readPackCampaign(params: { readonly tenantId: string; readonly timezone: string }): Promise<PackCampaignView | undefined> {
    const first = await this.firstCampaign(params.tenantId);
    return first ? toPackView(first, params.timezone) : undefined;
  }

  async savePackCampaign(params: { readonly tenantId: string; readonly timezone: string; readonly input: PackCampaignInput }): Promise<void> {
    const { input } = params;
    const window = toModuleWindow({ validFrom: input.validFrom, validTo: input.validTo, timezone: params.timezone });
    const fields = {
      title: input.title, text: input.text, terms: input.terms, isActive: input.isActive, ...window, isAutomatic: input.isAutomatic,
      discount: { kind: DISCOUNT_KIND.PERCENT, value: input.discountPercent, maxDiscountCents: null, minSubtotalCents: null },
      leadCapture: { enabled: !input.isAutomatic, fields: { name: FIELD_REQUIREMENT.OPTIONAL, phone: FIELD_REQUIREMENT.REQUIRED, email: FIELD_REQUIREMENT.REQUIRED }, consentText: LEAD_CONSENT_TEXT },
    };
    const existing = await this.firstCampaign(params.tenantId);
    if (existing) {
      await this.coupons.useCases.updateCampaign.execute({
        companyId: params.tenantId, id: existing.id, input: updateCampaignSchema.parse({ ...fields, ...(input.couponCode ? { fixedCode: input.couponCode } : {}) }),
      });
      return;
    }
    const code = input.couponCode || generateCouponCode({ randomInt: cryptoRandomInt });
    await this.coupons.useCases.createCampaign.execute({
      companyId: params.tenantId, input: createCampaignSchema.parse({ ...fields, name: input.title || DEFAULT_CAMPAIGN_NAME, codeMode: CODE_MODE.FIXED, fixedCode: code }),
    });
  }

  private async listOpenPercent(tenantId: string): Promise<readonly ModulePublicCampaign[]> {
    const open = await this.coupons.useCases.listPublicCampaigns.execute({ companyId: tenantId });
    return open.filter((campaign) => campaign.discount.kind === DISCOUNT_KIND.PERCENT);
  }

  private async firstCampaign(tenantId: string): Promise<Campaign | undefined> {
    const page = await this.coupons.useCases.listCampaigns.execute({ companyId: tenantId, page: 1, pageSize: 1, sort: 'createdAt', order: 'asc' });
    return page.data[0];
  }
}
