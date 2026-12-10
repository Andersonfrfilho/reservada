// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import { COUPON_ALREADY_USED_BY_PERSON_MESSAGE, INVALID_COUPON_MESSAGE, OFFER_FALLBACK_NAME } from '@/modules/campaigns/campaign.constant';
import { hasPersonUsedCoupon } from '@/modules/campaigns/couponPersonUse';
import type { CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import { decideDiscounts, DISCOUNT_WINNER, type OfferMatch } from '@/modules/campaigns/offerDecision';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import { preparePackageBooking } from '@/modules/reservations/reservationPackageRules';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { resolveParty } from '@/shared/booking/party';
import { boletoClearsBeforeCheckIn, boletoHoldExpiresAt, buildPaymentTerms, localDayOf, PAYMENT_METHOD } from '@/shared/booking/paymentTerms';
import { isPublicChannel } from '@/shared/booking/publicChannel';
import { securityDepositRequirementOf } from '@/shared/booking/securityDeposit';
import { shiftIsoDate } from '@/shared/booking/packageBookingRules';
import type { StayPricing } from '@/shared/booking/stayPricing';
import { ValidationError } from '@/shared/errors/AppError';
import { normalizePhone } from '@/shared/text/formatters';
import { BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';

import { BALANCE_CALENDAR_LOOKBACK_DAYS, BOLETO_ASSUMED_DUE_DAYS, BOLETO_CLEARING_LOOKAHEAD_DAYS, QUOTE_COUPON_STATUS, QUOTE_MESSAGE, QUOTE_MESSAGE_CHECK_OUT, QUOTE_STATUS } from './quote.constant';
import { describeCouponBeatsOfferReason, describeNightReasons, describeOfferBeatsCouponReason, describeOfferReason, describePaymentReasons } from './quoteReasons';
import type { QuoteCoupon, QuoteOffer, QuoteStayParams, StayQuote } from './quoteStay.types';

type QuoteServiceDependencies = {
  readonly database: Database;
  readonly packagesService: Pick<PackagesService, 'findById'>;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings'>;
  readonly holidayCalendars: Pick<HolidayCalendarProvider, 'calendarForRange'>;
  // Absent (no coupon module), a typed code is reported as unavailable.
  readonly campaigns?: Pick<CampaignSiteService, 'resolveCoupon' | 'estimateBooking' | 'findOffer' | 'resolveLegacyDiscount' | 'describeForSuggestion'> | undefined;
  readonly now?: (() => Date) | undefined;
};

type AppliedDiscounts = { readonly offer: QuoteOffer | null; readonly coupon: QuoteCoupon | null; readonly discountCents: number; readonly reasons: readonly string[] };

function fixedPricing(totalCents: number): StayPricing {
  return { subtotalCents: totalCents, nights: [], partyLines: [], optionKey: null, optionLabel: null };
}

// The one quote of a stay, in integer cents, for the site, the bot and the panel. Read-only: a coupon is checked, never redeemed.
export class QuoteService {
  constructor(private readonly dependencies: QuoteServiceDependencies) {}

  async quoteStay(params: QuoteStayParams): Promise<StayQuote> {
    const { database, packagesService, tenantsService } = this.dependencies;
    const now = (this.dependencies.now ?? (() => new Date()))();
    const today = readLocalClock({ now, timezone: BUSINESS_TIME_ZONE }).date;
    if (params.checkIn < today) throw new ValidationError(QUOTE_MESSAGE.PAST_CHECK_IN, { field: 'checkIn' });
    const item = await packagesService.findById({ tenantId: params.tenantId, packageId: params.packageId });
    const isReversed = params.checkOut !== null && (item.category === 'lodging' ? params.checkOut <= params.checkIn : params.checkOut < params.checkIn);
    if (isReversed) throw new ValidationError(QUOTE_MESSAGE_CHECK_OUT, { field: 'checkOut' });
    const party = resolveParty({ adults: params.adults, children: params.childrenAges.length, childrenAges: params.childrenAges });
    const prepared = await preparePackageBooking({
      executor: database, tenantId: params.tenantId, holidayCalendars: this.dependencies.holidayCalendars, isTeamOverride: params.isTeamOverride === true && params.fixedTotalCents !== undefined,
      input: {
        kind: item.category, packageId: item.id, guestName: '', guestPhone: '', guestEmail: null, checkIn: params.checkIn, checkOut: params.checkOut, notes: '',
        guests: party.guests, adults: party.adults, children: party.children, childrenAges: party.childrenAges, hasPet: params.hasPet, priceOptionKey: params.priceOptionKey,
      },
    });
    const pricing = params.fixedTotalCents === undefined ? prepared.pricing : fixedPricing(params.fixedTotalCents);
    if (!pricing) return { status: QUOTE_STATUS.ON_REQUEST, packageId: item.id, checkIn: prepared.checkIn, checkOut: prepared.checkOut, reasons: [QUOTE_MESSAGE.ON_REQUEST] };
    const listPriceCents = pricing.subtotalCents;
    const rules = resolveBookingRules((await tenantsService.getSiteSettings(params.tenantId)).bookingRules);
    // The new offer rules (the bigger of offer and coupon, never both) only run where the quote becomes the paid hold; everywhere else the quote shows what the request stores.
    const isHoldable = rules.isPrepaidBookingEnabled && item.category === 'lodging';
    const discounts = params.fixedTotalCents !== undefined ? { offer: null, coupon: null, discountCents: 0, reasons: [] }
      : isHoldable ? await this.applyDiscounts({ params, listPriceCents, now }) : await this.applyLegacyDiscounts({ params, listPriceCents });
    const { offer, coupon } = discounts;
    const totalCents = listPriceCents - discounts.discountCents;
    const calendar = rules.isPrepaidBookingEnabled ? await this.dependencies.holidayCalendars.calendarForRange({ tenantId: params.tenantId, from: shiftIsoDate(prepared.checkIn, -BALANCE_CALENDAR_LOOKBACK_DAYS), to: prepared.checkIn }) : undefined;
    const baseTerms = buildPaymentTerms({ totalCents, rules, depositPercentOverride: prepared.depositPercent, checkIn: prepared.checkIn, today, now, channel: params.channel, calendar });
    const boletoHold = baseTerms.paymentMethods.includes(PAYMENT_METHOD.BOLETO)
      ? await this.boletoHold({ tenantId: params.tenantId, today, checkIn: prepared.checkIn, extraBusinessDays: rules.boletoExtraBusinessDays }) : null;
    // Too close to the check-in for a boleto to clear (1 to 3 business days after payment): only Pix and card are offered.
    const terms = boletoHold !== null ? baseTerms : { ...baseTerms, paymentMethods: baseTerms.paymentMethods.filter((method) => method !== PAYMENT_METHOD.BOLETO) };
    const hasBoleto = boletoHold !== null;
    return {
      status: QUOTE_STATUS.PRICED, packageId: item.id, checkIn: prepared.checkIn, checkOut: prepared.checkOut,
      nights: pricing.nights, partyLines: pricing.partyLines, optionKey: pricing.optionKey, optionLabel: pricing.optionLabel,
      subtotalCents: listPriceCents, listPriceCents, offer, coupon, discountCents: discounts.discountCents, totalCents, ...terms, willHold: isHoldable, boletoHoldExpiresAt: boletoHold,
      securityDeposit: isHoldable ? securityDepositRequirementOf({ rules, checkIn: prepared.checkIn, today }) : null,
      reasons: [
        ...describeNightReasons(pricing.nights), ...discounts.reasons,
        ...(terms.isPrepaidBookingEnabled ? describePaymentReasons({ isFullPaymentDue: terms.isFullPaymentDue, hasBoleto }) : []),
      ],
    };
  }

  // Null when a boleto paid on the last day could not clear before the check-in.
  private async boletoHold(params: { readonly tenantId: string; readonly today: string; readonly checkIn: string; readonly extraBusinessDays: number }): Promise<string | null> {
    const dueOn = shiftIsoDate(params.today, BOLETO_ASSUMED_DUE_DAYS);
    const calendar = await this.dependencies.holidayCalendars.calendarForRange({ tenantId: params.tenantId, from: params.today, to: dueOn });
    const holdExpiresAt = boletoHoldExpiresAt({ dueOn, extraBusinessDays: params.extraBusinessDays, calendar, checkIn: params.checkIn });
    // The clearing days come after the last day to pay: a short window of the calendar, never the whole way to a faraway check-in.
    const lastPayDay = localDayOf(holdExpiresAt);
    const clearingCalendar = await this.dependencies.holidayCalendars.calendarForRange({ tenantId: params.tenantId, from: shiftIsoDate(lastPayDay, -1), to: shiftIsoDate(lastPayDay, BOLETO_CLEARING_LOOKAHEAD_DAYS) });
    return boletoClearsBeforeCheckIn({ holdExpiresAt, checkIn: params.checkIn, calendar: clearingCalendar }) ? holdExpiresAt : null;
  }

  // What a request that does not become a hold stores (`CampaignSiteService.resolveLegacyDiscount`, shared with the creation): the typed coupon, or else the
  // automatic campaign; one discount, the person's one use included. The automatic campaign is the one the creation would redeem: the one `resolveLegacyDiscount` picks, priced by the module for this package and price.
  private async applyLegacyDiscounts(params: { readonly params: QuoteStayParams; readonly listPriceCents: number }): Promise<AppliedDiscounts> {
    const { campaigns } = this.dependencies;
    const { tenantId } = params.params;
    if (params.params.couponCode?.trim()) {
      const coupon = await this.checkCoupon({ params: params.params, subtotalCents: params.listPriceCents });
      return { offer: null, coupon, discountCents: coupon?.discountCents ?? 0, reasons: coupon?.message ? [coupon.message] : [] };
    }
    if (!campaigns || await this.hasPersonUsed(params.params)) return { offer: null, coupon: null, discountCents: 0, reasons: [] };
    const chosen = await campaigns.resolveLegacyDiscount({ tenantId, couponCode: null, isAutomaticAllowed: true });
    if (!chosen) return { offer: null, coupon: null, discountCents: 0, reasons: [] };
    const discounted = await campaigns.estimateBooking({
      tenantId, couponCode: chosen.coupon.couponCode, campaignId: chosen.coupon.campaignId, packageId: params.params.packageId, priceCents: params.listPriceCents, ...this.customerRefOf(params.params),
    });
    if (discounted === null || discounted >= params.listPriceCents) return { offer: null, coupon: null, discountCents: 0, reasons: [] };
    const discountCents = params.listPriceCents - Math.max(0, discounted);
    const offer = { id: chosen.coupon.campaignId, name: (await campaigns.describeForSuggestion({ tenantId, campaignId: chosen.coupon.campaignId }))?.title ?? OFFER_FALLBACK_NAME, discountCents };
    return { offer, coupon: null, discountCents, reasons: [describeOfferReason(offer)] };
  }

  private async hasPersonUsed(params: QuoteStayParams): Promise<boolean> {
    return params.person !== undefined && await hasPersonUsedCoupon({ executor: this.dependencies.database, tenantId: params.tenantId, person: params.person });
  }

  private customerRefOf(params: QuoteStayParams): { readonly customerRef?: string } {
    // The creation's key (`ContactsRepository.upsert` phone), so the per-customer limits count the same person.
    const customerRef = params.person ? normalizePhone(params.person.phone) : undefined;
    return customerRef ? { customerRef } : {};
  }

  // The automatic offer and the typed coupon over the list price (only for a stay that becomes a hold): the module's own rules say what each is worth,
  // and only the bigger one applies (one discount per booking). Nothing is redeemed here (a use is counted when the booking is made).
  private async applyDiscounts(params: { readonly params: QuoteStayParams; readonly listPriceCents: number; readonly now: Date }): Promise<AppliedDiscounts> {
    const { listPriceCents } = params;
    const hasUsed = await this.hasPersonUsed(params.params);
    const found = hasUsed ? undefined : await this.dependencies.campaigns?.findOffer({
      tenantId: params.params.tenantId, packageId: params.params.packageId, priceCents: listPriceCents, at: params.now, ...this.customerRefOf(params.params),
    });
    const candidate: OfferMatch | null = found ?? null;
    const checked = await this.checkCoupon({ params: params.params, subtotalCents: listPriceCents });
    const decision = decideDiscounts({ listPriceCents, offer: candidate, couponDiscountCents: checked?.status === QUOTE_COUPON_STATUS.APPLIED ? checked.discountCents : null });
    const hasOffer = decision.winner === DISCOUNT_WINNER.OFFER;
    const offer = hasOffer && candidate ? { id: candidate.campaignId, name: candidate.name, discountCents: decision.offerDiscountCents } : null;
    const reasons = [...(offer ? [describeOfferReason(offer)] : [])];
    let coupon = checked;
    if (checked && decision.isCouponSuperseded && candidate) {
      const message = describeOfferBeatsCouponReason({ couponCode: checked.code, offerName: candidate.name });
      coupon = { ...checked, status: QUOTE_COUPON_STATUS.SUPERSEDED, discountCents: 0, message };
    } else if (checked?.status === QUOTE_COUPON_STATUS.APPLIED && candidate && decision.winner === DISCOUNT_WINNER.COUPON) {
      reasons.push(describeCouponBeatsOfferReason({ couponCode: checked.code, offerName: candidate.name }));
    }
    if (coupon?.message) reasons.push(coupon.message);
    return { offer, coupon, discountCents: decision.offerDiscountCents + decision.couponDiscountCents, reasons };
  }

  // A typed code that does not hold is reported on the quote (the price stays without it); redeeming happens when the reservation is made.
  private async checkCoupon(params: { readonly params: QuoteStayParams; readonly subtotalCents: number }): Promise<QuoteCoupon | null> {
    const { campaigns } = this.dependencies;
    const code = params.params.couponCode?.trim();
    if (!code) return null;
    if (await this.hasPersonUsed(params.params)) return { code, status: QUOTE_COUPON_STATUS.INVALID, discountPercent: null, discountCents: 0, message: isPublicChannel(params.params.channel) && params.params.person === undefined ? INVALID_COUPON_MESSAGE : COUPON_ALREADY_USED_BY_PERSON_MESSAGE };
    // The site is public: every refusal reads the same, so the answer cannot tell a guesser which codes exist. Staff and the bot get the reason.
    const isPublic = isPublicChannel(params.params.channel);
    const invalid = (message: string): QuoteCoupon => ({ code, status: QUOTE_COUPON_STATUS.INVALID, discountPercent: null, discountCents: 0, message: isPublic ? INVALID_COUPON_MESSAGE : message });
    if (!campaigns) return invalid(QUOTE_MESSAGE.COUPON_UNAVAILABLE);
    try {
      const found = await campaigns.resolveCoupon({ tenantId: params.params.tenantId, code });
      const discounted = await campaigns.estimateBooking({ tenantId: params.params.tenantId, couponCode: found.couponCode ?? code, packageId: params.params.packageId, priceCents: params.subtotalCents });
      if (discounted === null) return invalid(QUOTE_MESSAGE.COUPON_NOT_APPLICABLE);
      return { code: found.couponCode ?? code, status: QUOTE_COUPON_STATUS.APPLIED, discountPercent: found.discountPercent, discountCents: Math.min(params.subtotalCents, Math.max(0, params.subtotalCents - discounted)), message: null };
    } catch (error) {
      if (error instanceof ValidationError) return invalid(error.message);
      throw error;
    }
  }
}
