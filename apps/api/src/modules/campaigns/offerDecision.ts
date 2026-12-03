// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// The automatic offer (a campaign without a code) that applies to a stay, with the discount the module computed for it.
export type OfferMatch = {
  readonly campaignId: string;
  readonly name: string;
  readonly discountCents: number;
  readonly stacksWithCoupon: boolean;
};

export const DISCOUNT_WINNER = { NONE: 'none', OFFER: 'offer', COUPON: 'coupon', BOTH: 'both' } as const;
export type DiscountWinner = (typeof DISCOUNT_WINNER)[keyof typeof DISCOUNT_WINNER];

export type DiscountDecision = {
  readonly winner: DiscountWinner;
  readonly offerDiscountCents: number;
  readonly couponDiscountCents: number;
  readonly totalCents: number;
  // Set when a valid typed coupon lost to a bigger, non-stacking offer: the quote says so.
  readonly isCouponSuperseded: boolean;
};

// `couponDiscountCents` is the coupon's discount over the price it would get (the list price, or the price after the offer when the offer stacks);
// null when no valid coupon was typed. The total never goes below zero, and the pieces always add up to list - total.
export function decideDiscounts(params: { readonly listPriceCents: number; readonly offer: OfferMatch | null; readonly couponDiscountCents: number | null }): DiscountDecision {
  const { listPriceCents, offer } = params;
  const offerCents = offer === null ? 0 : Math.min(listPriceCents, Math.max(0, offer.discountCents));
  const couponCents = params.couponDiscountCents === null ? 0 : Math.max(0, params.couponDiscountCents);
  const hasOffer = offer !== null && offerCents > 0;
  const hasCoupon = params.couponDiscountCents !== null && couponCents > 0;
  if (hasOffer && hasCoupon && offer.stacksWithCoupon) {
    const applied = Math.min(couponCents, listPriceCents - offerCents);
    return { winner: DISCOUNT_WINNER.BOTH, offerDiscountCents: offerCents, couponDiscountCents: applied, totalCents: listPriceCents - offerCents - applied, isCouponSuperseded: false };
  }
  if (hasOffer && (!hasCoupon || offerCents >= couponCents)) {
    return { winner: DISCOUNT_WINNER.OFFER, offerDiscountCents: offerCents, couponDiscountCents: 0, totalCents: listPriceCents - offerCents, isCouponSuperseded: hasCoupon };
  }
  if (hasCoupon) {
    const applied = Math.min(couponCents, listPriceCents);
    return { winner: DISCOUNT_WINNER.COUPON, offerDiscountCents: 0, couponDiscountCents: applied, totalCents: listPriceCents - applied, isCouponSuperseded: false };
  }
  return { winner: DISCOUNT_WINNER.NONE, offerDiscountCents: 0, couponDiscountCents: 0, totalCents: listPriceCents, isCouponSuperseded: false };
}
