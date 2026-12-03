// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import {
  CouponError, DISCOUNT_KIND, normalizeCouponCode, FIELD_REQUIREMENT, CODE_MODE, createCampaignSchema, updateCampaignSchema, cryptoRandomInt, generateCouponCode,
  type Campaign, type CaptureOutcome, type PublicCampaign as ModulePublicCampaign,
} from '@adatechnology/coupon-contracts';
import type { CouponModule } from '@adatechnology/coupon-module';

import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { campaignOfferSettings } from '@/infra/database/schema';
import { ValidationError } from '@/shared/errors/AppError';

import { CAMPAIGN_UNAVAILABLE_MESSAGE, COUPON_PROBE_ITEM, BOOKING_ORDER_KIND, DEFAULT_CAMPAIGN_NAME, DEFAULT_LEAD_TAG, INVALID_COUPON_MESSAGE, LEAD_CONSENT_TEXT, OFFER_ORDER_KIND, OFFER_FALLBACK_NAME } from './campaign.constant';
import { toLocalDates, toModuleWindow } from './campaignWindow';
import type { OfferMatch } from './offerDecision';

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

export type ValidCoupon = { readonly couponCode: string | null; readonly discountPercent: number; readonly campaignId: string };

// `couponCode` is null when the person was already registered and the campaign has a personal code: the code is not repeated on screen.
export type CapturedLead = { readonly outcome: CaptureOutcome; readonly couponCode: string | null; readonly discountPercent: number; readonly validTo: string | null };

// What a suggestion shows of a campaign: title, explanation, the discount in words, and the code only when it is one fixed code (others are per contact).
export type SuggestedCampaign = {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly discountLabel: string;
  readonly code: string | null;
  readonly isActive: boolean;
};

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

// A coupon stored on a booking: the code, or for an automatic offer (no code) the campaign.
export type BookingCouponTarget = { readonly couponCode: string | null; readonly campaignId?: string | undefined };

export type BookingCouponParams = {
  // Where the use is counted: the booking itself (default) or, for an automatic offer stacked with a typed coupon, its own order so both can live on one reservation.
  readonly orderKind?: string | undefined;
  readonly tenantId: string;
  readonly coupon: BookingCouponTarget;
  readonly reservationId: string;
  readonly packageId: string | null;
  readonly priceCents: number | null;
  readonly customerRef: string;
};

function bookingOrderRef(params: { readonly reservationId: string; readonly kind?: string | undefined }): { readonly kind: string; readonly id: string } {
  return { kind: params.kind ?? BOOKING_ORDER_KIND, id: params.reservationId };
}

// The automatic offer of a quoted hold can no longer be redeemed (limit reached, window closed): the price the guest saw is gone.
export class OfferUnavailableError extends ValidationError {}

function bookingCouponTarget(coupon: BookingCouponTarget): { readonly code?: string; readonly campaignId?: string } {
  return coupon.couponCode ? { code: coupon.couponCode } : { ...(coupon.campaignId ? { campaignId: coupon.campaignId } : {}) };
}

function bookingItem(params: { readonly packageId: string | null; readonly priceCents: number | null }): { readonly productId: string; readonly priceCents: number; readonly quantity: number } {
  return { productId: params.packageId ?? COUPON_PROBE_ITEM.productId, priceCents: params.priceCents ?? 0, quantity: 1 };
}

function toInvalidCouponError(error: unknown): unknown {
  return error instanceof CouponError ? new ValidationError(INVALID_COUPON_MESSAGE, { field: 'couponCode' }) : error;
}

function toValidationError(error: unknown): unknown {
  return error instanceof CouponError ? new ValidationError(CAMPAIGN_UNAVAILABLE_MESSAGE) : error;
}

// The app's view of the coupon module: the site and the booking keep their percent-and-dates vocabulary, the module keeps the data.
export class CampaignSiteService {
  // `database` only serves the Reservada-only offer settings; without it every offer reads as not stacking.
  constructor(private readonly coupons: CouponModule, private readonly database?: Database) {}

  // The campaign the site banner shows: open, a percent offer, preferring the one that collects contacts; undefined while none is open.
  async findPublic(params: { readonly tenantId: string; readonly timezone: string }): Promise<SiteCampaign | undefined> {
    const open = await this.listOpenPercent(params.tenantId);
    const chosen = open.find((campaign) => campaign.leadCapture.enabled) ?? open[0];
    return chosen ? toSiteCampaign(chosen, params.timezone) : undefined;
  }

  async captureLead(params: { readonly tenantId: string; readonly timezone: string; readonly lead: { readonly name: string | null; readonly phone: string; readonly email: string } }): Promise<CapturedLead> {
    const campaign = (await this.listOpenPercent(params.tenantId)).find((candidate) => candidate.leadCapture.enabled);
    if (!campaign) throw new ValidationError(CAMPAIGN_UNAVAILABLE_MESSAGE);
    const result = await this.coupons.useCases.captureLead.execute({
      companyId: params.tenantId, campaignId: campaign.id, input: { ...(params.lead.name ? { name: params.lead.name } : {}), phone: params.lead.phone, email: params.lead.email, consent: true },
    }).catch((error: unknown) => { throw toValidationError(error); });
    return { outcome: result.outcome, couponCode: result.couponCode, discountPercent: campaign.discount.value, validTo: toSiteCampaign(campaign, params.timezone).validTo };
  }

  // Finds the coupon a booking typed. The percent comes from the campaign, never from the form.
  async resolveCoupon(params: { readonly tenantId: string; readonly code: string }): Promise<ValidCoupon> {
    const validation = await this.coupons.useCases.validateCoupon.execute({ companyId: params.tenantId, code: normalizeCouponCode(params.code), items: [COUPON_PROBE_ITEM] });
    const discount = validation.campaign?.discount;
    if (!validation.valid || !validation.campaign || discount?.kind !== DISCOUNT_KIND.PERCENT || !validation.code) throw new ValidationError(INVALID_COUPON_MESSAGE, { field: 'couponCode' });
    return { couponCode: validation.code, discountPercent: discount.value, campaignId: validation.campaign.id };
  }

  // The campaign that applies by itself to a booking made now; undefined when none does.
  async findAutomatic(params: { readonly tenantId: string }): Promise<ValidCoupon | undefined> {
    const found = await this.coupons.useCases.findAutomatic.execute({ companyId: params.tenantId, items: [COUPON_PROBE_ITEM] });
    if (found?.campaign.discount.kind !== DISCOUNT_KIND.PERCENT) return undefined;
    const campaign = await this.coupons.useCases.getCampaign.execute({ companyId: params.tenantId, id: found.campaign.id });
    return { couponCode: campaign.fixedCode, discountPercent: found.campaign.discount.value, campaignId: campaign.id };
  }

  // The booking is an order of the module: the use is counted (limits, per-customer cap, minimum subtotal) and the module returns the discount it applied.
  // Without a price estimate there is nothing to discount (the module refuses a zero discount), so the coupon stays recorded and no use is consumed.
  async redeemForBooking(params: BookingCouponParams): Promise<{ readonly discountedPriceCents: number | null }> {
    if (params.priceCents === null) return { discountedPriceCents: null };
    const { redemption } = await this.coupons.useCases.redeemCoupon.execute({
      companyId: params.tenantId, ...bookingCouponTarget(params.coupon), orderRef: bookingOrderRef({ reservationId: params.reservationId, kind: params.orderKind }),
      items: [bookingItem(params)], customerRef: params.customerRef,
    }).catch((error: unknown) => { throw params.orderKind === OFFER_ORDER_KIND && error instanceof CouponError ? new OfferUnavailableError(CAMPAIGN_UNAVAILABLE_MESSAGE) : toInvalidCouponError(error); });
    return { discountedPriceCents: params.priceCents - redemption.discountCents };
  }

  // Idempotent: a request that never redeemed, or was already released, answers the same. The booking use (typed coupon, or the legacy automatic campaign)
  // is always released; the automatic offer use only when the row has one. One failing never blocks the other: both run, then the failures are rethrown together.
  async releaseBooking(params: { readonly tenantId: string; readonly reservationId: string; readonly hasOffer?: boolean | undefined }): Promise<void> {
    const kinds = params.hasOffer === true ? [BOOKING_ORDER_KIND, OFFER_ORDER_KIND] : [BOOKING_ORDER_KIND];
    const results = await Promise.allSettled(kinds.map((kind) => this.coupons.useCases.releaseRedemption.execute({
      companyId: params.tenantId, orderRef: bookingOrderRef({ reservationId: params.reservationId, kind }),
    })));
    const failures = results.flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : []));
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'release of the coupon and the offer use both failed');
  }

  // The coupon or automatic campaign a request without a quote would store (the legacy rule): the typed code wins, otherwise the automatic campaign
  // found with the probe item (percent offers only). One function for the quote and the creation, so the guest never sees another number than the stored one.
  async resolveLegacyDiscount(params: { readonly tenantId: string; readonly couponCode: string | null | undefined; readonly isAutomaticAllowed: boolean }): Promise<{ readonly coupon: ValidCoupon; readonly isTyped: boolean } | undefined> {
    if (params.couponCode) return { coupon: await this.resolveCoupon({ tenantId: params.tenantId, code: params.couponCode }), isTyped: true };
    if (!params.isAutomaticAllowed) return undefined;
    const automatic = await this.findAutomatic({ tenantId: params.tenantId });
    return automatic ? { coupon: automatic, isTyped: false } : undefined;
  }

  // The best open automatic offer for this package and price, by the module's own eligibility (window, package scope, limits, minimum subtotal, cap).
  // Read-only: the use is only counted when the booking redeems it.
  async findOffer(params: { readonly tenantId: string; readonly packageId: string; readonly priceCents: number; readonly at?: Date | undefined; readonly customerRef?: string | undefined }): Promise<OfferMatch | undefined> {
    const found = await this.coupons.useCases.findAutomatic.execute({
      companyId: params.tenantId, items: [bookingItem({ packageId: params.packageId, priceCents: params.priceCents })], ...(params.at ? { at: params.at } : {}), ...(params.customerRef ? { customerRef: params.customerRef } : {}),
    });
    if (!found || found.validation.discountCents <= 0) return undefined;
    return {
      campaignId: found.campaign.id, name: found.campaign.title || OFFER_FALLBACK_NAME, discountCents: found.validation.discountCents,
      stacksWithCoupon: await this.readStacksWithCoupon({ tenantId: params.tenantId, campaignId: found.campaign.id }),
    };
  }

  private async readStacksWithCoupon(params: { readonly tenantId: string; readonly campaignId: string }): Promise<boolean> {
    if (!this.database) return false;
    const [row] = await this.database.select({ stacksWithCoupon: campaignOfferSettings.stacksWithCoupon }).from(campaignOfferSettings)
      .where(and(eq(campaignOfferSettings.tenantId, params.tenantId), eq(campaignOfferSettings.campaignId, params.campaignId)));
    return row?.stacksWithCoupon ?? false;
  }

  // The estimate after an edit, from the module's own rules (cap, minimum subtotal). Null when the module does not price it (e.g. its own use already filled the limit).
  async estimateBooking(params: {
    readonly tenantId: string; readonly couponCode: string | null; readonly campaignId?: string | undefined; readonly packageId: string | null; readonly priceCents: number; readonly customerRef?: string | undefined;
  }): Promise<number | null> {
    const quote = await this.coupons.useCases.quoteCoupon.execute({
      companyId: params.tenantId, ...bookingCouponTarget({ couponCode: params.couponCode, ...(params.campaignId ? { campaignId: params.campaignId } : {}) }),
      items: [bookingItem({ packageId: params.packageId, priceCents: params.priceCents })], ...(params.customerRef ? { customerRef: params.customerRef } : {}),
    }).catch(() => undefined);
    return quote?.valid ? quote.totalCents : null;
  }

  // Undefined when the campaign was deleted: the rule keeps existing, it just has nothing to offer.
  async describeForSuggestion(params: { readonly tenantId: string; readonly campaignId: string }): Promise<SuggestedCampaign | undefined> {
    const campaign = await this.coupons.useCases.getCampaign.execute({ companyId: params.tenantId, id: params.campaignId }).catch((error: unknown) => {
      if (error instanceof CouponError) return undefined;
      throw error;
    });
    if (!campaign) return undefined;
    const { discount } = campaign;
    const discountLabel = discount.kind === DISCOUNT_KIND.PERCENT ? `${discount.value}% de desconto` : `R$ ${(discount.value / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} de desconto`;
    return { id: campaign.id, title: campaign.title || campaign.name, text: campaign.text, discountLabel, code: campaign.fixedCode, isActive: campaign.isActive };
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
      companyId: params.tenantId, input: createCampaignSchema.parse({ ...fields, leadTag: DEFAULT_LEAD_TAG, name: input.title || DEFAULT_CAMPAIGN_NAME, codeMode: CODE_MODE.FIXED, fixedCode: code }),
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
