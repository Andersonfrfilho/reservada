// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { OfferUnavailableError, type CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import { OFFER_ORDER_KIND } from '@/modules/campaigns/campaign.constant';
import { PriceChangedMeanwhileError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { ReservationHoldTerms } from './reservation.types';

const logger = createLogger('reservation-offers');

export type AppliedOffer = { readonly campaignId: string; readonly name: string; readonly discountCents: number };

// Counts the use of the automatic offer the quote applied, under its own order (kept apart from the reservation order the coupon uses).
// The offer ran out or changed between the quote and the hold: the guest sees the new price instead of paying a different one.
export async function redeemQuotedOffer(params: {
  readonly campaigns: Pick<CampaignSiteService, 'redeemForBooking' | 'releaseBooking'>; readonly tenantId: string; readonly offer: NonNullable<ReservationHoldTerms['offer']>;
  readonly reservationId: string; readonly packageId: string | null; readonly priceCents: number | null; readonly customerRef: string;
}): Promise<AppliedOffer> {
  const { offer } = params;
  if (params.priceCents === null) throw new PriceChangedMeanwhileError();
  try {
    const { discountedPriceCents } = await params.campaigns.redeemForBooking({
      tenantId: params.tenantId, coupon: { couponCode: null, campaignId: offer.campaignId }, orderKind: OFFER_ORDER_KIND, reservationId: params.reservationId,
      packageId: params.packageId, priceCents: params.priceCents, customerRef: params.customerRef,
    });
    const discountCents = params.priceCents - (discountedPriceCents ?? params.priceCents);
    if (discountCents !== offer.discountCents) {
      await releaseQuietly({ campaigns: params.campaigns, tenantId: params.tenantId, reservationId: params.reservationId });
      throw new PriceChangedMeanwhileError();
    }
    return { campaignId: offer.campaignId, name: offer.name, discountCents };
  } catch (error) {
    if (error instanceof OfferUnavailableError) throw new PriceChangedMeanwhileError();
    throw error;
  }
}

// Cleanup before the 409: a failed release is logged (no personal data), never hides the price change the guest must see.
async function releaseQuietly(params: { readonly campaigns: Pick<CampaignSiteService, 'releaseBooking'>; readonly tenantId: string; readonly reservationId: string }): Promise<void> {
  try {
    await params.campaigns.releaseBooking({ tenantId: params.tenantId, reservationId: params.reservationId, hasOffer: true });
  } catch (error) {
    logger.error('offer use not released after a price change', { reservationId: params.reservationId, error: describeError(error) });
  }
}

// What the reservation row stores of the discounts: the figure after both, and the snapshot columns (only a request priced by a quote has one to snapshot).
export function discountColumns(params: {
  readonly estimatedPriceCents: number | null; readonly offer: AppliedOffer | undefined; readonly couponDiscountedPriceCents: number | null | undefined; readonly isHold: boolean;
}): {
  readonly discountedPriceCents: number | null; readonly listPriceCents: number | null; readonly offerCampaignId: string | null; readonly offerName: string | null;
  readonly offerDiscountCents: number | null; readonly couponDiscountCents: number | null;
} {
  const { estimatedPriceCents, offer } = params;
  const afterOffer = estimatedPriceCents === null ? null : estimatedPriceCents - (offer?.discountCents ?? 0);
  const afterCoupon = params.couponDiscountedPriceCents ?? null;
  const discountedPriceCents = afterCoupon ?? (offer && afterOffer !== null ? afterOffer : null);
  if (!params.isHold) return { discountedPriceCents, listPriceCents: null, offerCampaignId: null, offerName: null, offerDiscountCents: null, couponDiscountCents: null };
  return {
    discountedPriceCents, listPriceCents: estimatedPriceCents, offerCampaignId: offer?.campaignId ?? null, offerName: offer?.name ?? null,
    offerDiscountCents: offer?.discountCents ?? null, couponDiscountCents: afterCoupon !== null && afterOffer !== null ? afterOffer - afterCoupon : null,
  };
}
