// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import type { CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import { preparePackageBooking } from '@/modules/reservations/reservationPackageRules';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { resolveParty } from '@/shared/booking/party';
import { buildPaymentTerms, PAYMENT_METHOD } from '@/shared/booking/paymentTerms';
import { ValidationError } from '@/shared/errors/AppError';
import { BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';

import { QUOTE_COUPON_STATUS, QUOTE_MESSAGE, QUOTE_STATUS } from './quote.constant';
import { describeNightReasons, describePaymentReasons } from './quoteReasons';
import type { QuoteCoupon, QuoteStayParams, StayQuote } from './quoteStay.types';

type QuoteServiceDependencies = {
  readonly database: Database;
  readonly packagesService: Pick<PackagesService, 'findById'>;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings'>;
  readonly holidayCalendars: Pick<HolidayCalendarProvider, 'calendarForRange'>;
  // Absent (no coupon module), a typed code is reported as unavailable.
  readonly campaigns?: Pick<CampaignSiteService, 'resolveCoupon' | 'estimateBooking'> | undefined;
  readonly now?: (() => Date) | undefined;
};

// The one quote of a stay, in integer cents, for the site, the bot and the panel. Read-only: a coupon is checked, never redeemed.
export class QuoteService {
  constructor(private readonly dependencies: QuoteServiceDependencies) {}

  async quoteStay(params: QuoteStayParams): Promise<StayQuote> {
    const { database, packagesService, tenantsService } = this.dependencies;
    const now = (this.dependencies.now ?? (() => new Date()))();
    const today = readLocalClock({ now, timezone: BUSINESS_TIME_ZONE }).date;
    if (params.checkIn < today) throw new ValidationError(QUOTE_MESSAGE.PAST_CHECK_IN, { field: 'checkIn' });
    const item = await packagesService.findById({ tenantId: params.tenantId, packageId: params.packageId });
    const party = resolveParty({ adults: params.adults, children: params.childrenAges.length, childrenAges: params.childrenAges });
    const prepared = await preparePackageBooking({
      executor: database, tenantId: params.tenantId, holidayCalendars: this.dependencies.holidayCalendars,
      input: {
        kind: item.category, packageId: item.id, guestName: '', guestPhone: '', guestEmail: null, checkIn: params.checkIn, checkOut: params.checkOut, notes: '',
        guests: party.guests, adults: party.adults, children: party.children, childrenAges: party.childrenAges, hasPet: params.hasPet, priceOptionKey: params.priceOptionKey,
      },
    });
    const { pricing } = prepared;
    if (!pricing) return { status: QUOTE_STATUS.ON_REQUEST, packageId: item.id, checkIn: prepared.checkIn, checkOut: prepared.checkOut, reasons: [QUOTE_MESSAGE.ON_REQUEST] };
    const coupon = await this.checkCoupon({ params, subtotalCents: pricing.subtotalCents });
    const totalCents = pricing.subtotalCents - (coupon?.discountCents ?? 0);
    const rules = resolveBookingRules((await tenantsService.getSiteSettings(params.tenantId)).bookingRules);
    const terms = buildPaymentTerms({ totalCents, rules, depositPercentOverride: prepared.depositPercent, checkIn: prepared.checkIn, today, now, channel: params.channel });
    return {
      status: QUOTE_STATUS.PRICED, packageId: item.id, checkIn: prepared.checkIn, checkOut: prepared.checkOut,
      nights: pricing.nights, partyLines: pricing.partyLines, optionKey: pricing.optionKey, optionLabel: pricing.optionLabel,
      subtotalCents: pricing.subtotalCents, coupon, discountCents: coupon?.discountCents ?? 0, totalCents, ...terms,
      reasons: [
        ...describeNightReasons(pricing.nights), ...(coupon?.message ? [coupon.message] : []),
        ...describePaymentReasons({ isFullPaymentDue: terms.isFullPaymentDue, hasBoleto: terms.paymentMethods.includes(PAYMENT_METHOD.BOLETO) }),
      ],
    };
  }

  // A typed code that does not hold is reported on the quote (the price stays without it); redeeming happens when the reservation is made.
  private async checkCoupon(params: { readonly params: QuoteStayParams; readonly subtotalCents: number }): Promise<QuoteCoupon | null> {
    const { campaigns } = this.dependencies;
    const code = params.params.couponCode?.trim();
    if (!code) return null;
    const invalid = (message: string): QuoteCoupon => ({ code, status: QUOTE_COUPON_STATUS.INVALID, discountPercent: null, discountCents: 0, message });
    if (!campaigns) return invalid(QUOTE_MESSAGE.COUPON_UNAVAILABLE);
    try {
      const found = await campaigns.resolveCoupon({ tenantId: params.params.tenantId, code });
      const discounted = await campaigns.estimateBooking({ tenantId: params.params.tenantId, couponCode: found.couponCode ?? code, packageId: params.params.packageId, priceCents: params.subtotalCents });
      if (discounted === null) return invalid(QUOTE_MESSAGE.COUPON_NOT_APPLICABLE);
      return { code: found.couponCode ?? code, status: QUOTE_COUPON_STATUS.APPLIED, discountPercent: found.discountPercent, discountCents: params.subtotalCents - discounted, message: null };
    } catch (error) {
      if (error instanceof ValidationError) return invalid(error.message);
      throw error;
    }
  }
}
