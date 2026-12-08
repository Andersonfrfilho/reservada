// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SecurityDepositRequirement } from '@/shared/booking/securityDeposit';
import type { PersonIdentity } from '@/modules/campaigns/couponPersonUse';
import type { NightPriceLine } from '@/shared/booking/holidayPricing';
import type { PriceLine } from '@/shared/booking/packageBookingRules';
import type { PaymentMethod, QuoteChannel } from '@/shared/booking/paymentTerms';

import type { QUOTE_COUPON_STATUS, QUOTE_STATUS } from './quote.constant';

export type QuoteStayParams = {
  readonly tenantId: string;
  readonly packageId: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly adults: number;
  // One age per child; the price never comes from the caller.
  readonly childrenAges: readonly number[];
  readonly hasPet?: boolean | undefined;
  // Profile chosen by the guest, for packages whose profiles are not picked from the party.
  readonly priceOptionKey?: string | null | undefined;
  readonly couponCode?: string | null | undefined;
  readonly channel: QuoteChannel;
  // Who is asking, when known (bot, hold): the one-use-per-person rule then shows in the quote. The public site route sets it only from the contact the visitor typed in the form, so the quote refuses what the reservation would refuse.
  readonly person?: PersonIdentity | undefined;
  // Staff only: a total already settled (the estimate stored on a request, or the value the team set for a package sold on request).
  // It replaces the package price and skips the coupon (its discount is already in the figure).
  readonly fixedTotalCents?: number | undefined;
  // Staff only, with `fixedTotalCents`: the team overrides capacity, start weekday, minimum nights and fixed-length/season snapping on purpose; closed dates and days off are checked on the dates exactly as typed (what the hold blocks).
  readonly isTeamOverride?: boolean | undefined;
};

export type QuoteCoupon = {
  readonly code: string;
  readonly status: (typeof QUOTE_COUPON_STATUS)[keyof typeof QUOTE_COUPON_STATUS];
  readonly discountPercent: number | null;
  readonly discountCents: number;
  readonly message: string | null;
};

// The automatic offer applied to the quote. `id` is internal: the public route never returns it.
export type QuoteOffer = {
  readonly id: string;
  readonly name: string;
  readonly discountCents: number;
};

export type PricedStayQuote = {
  readonly status: typeof QUOTE_STATUS.PRICED;
  readonly packageId: string;
  // The dates the package rules settled (a fixed length moves the end date).
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly nights: readonly NightPriceLine[];
  readonly partyLines: readonly PriceLine[];
  readonly optionKey: string | null;
  readonly optionLabel: string | null;
  // The price before any discount (same figure as `listPriceCents`, kept for callers that read `subtotalCents`).
  readonly subtotalCents: number;
  readonly listPriceCents: number;
  readonly offer: QuoteOffer | null;
  readonly coupon: QuoteCoupon | null;
  // Offer plus coupon: `totalCents` is `listPriceCents` minus this, never below zero.
  readonly discountCents: number;
  readonly totalCents: number;
  readonly depositPercent: number;
  readonly depositCents: number;
  readonly balanceCents: number;
  readonly balanceDueOn: string | null;
  readonly isFullPaymentDue: boolean;
  readonly paymentMethods: readonly PaymentMethod[];
  // The discount for paying the deposit (or the whole stay) by Pix: the percent and what it takes off `depositCents` (0 when none).
  readonly pixDiscountPercent: number;
  readonly pixDiscountCents: number;
  // Null when the company does not take paid pre-reservations.
  readonly holdExpiresAt: string | null;
  // How long a boleto keeps the dates (due date + extra business days); null without boleto.
  readonly boletoHoldExpiresAt: string | null;
  readonly isPrepaidBookingEnabled: boolean;
  // True when a request for this stay becomes a paid hold (`PlaceHoldService.holdOrRequest` places it); the site words its promise from this.
  readonly willHold: boolean;
  // A hold made today for this check-in falls inside the cancellation deadline and owes this deposit (T3.5); the site shows the term. Null otherwise.
  readonly securityDeposit: SecurityDepositRequirement | null;
  readonly reasons: readonly string[];
};

export type OnRequestStayQuote = {
  readonly status: typeof QUOTE_STATUS.ON_REQUEST;
  readonly packageId: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly reasons: readonly string[];
};

export type StayQuote = PricedStayQuote | OnRequestStayQuote;
