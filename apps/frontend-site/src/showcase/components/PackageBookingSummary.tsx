// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { describeSchedule, estimatePrice, withAdjustmentLine, type PartyComposition } from '../../../../api/src/shared/booking/packageBookingRules';
import { t } from '../../i18n/messages';
import { tNodes } from '../../i18n/tNodes';
import type { StayQuoteBody, StayQuoteView } from '../../api/types';
import { useIsPrepaidBooking } from '../../context/SiteContext';
import { useStayCalendar } from '../hooks/useStayCalendar';
import { useStayQuote } from '../hooks/useStayQuote';
import { resolveOfferStay } from '../stayCalendar';
import { parseIso } from '../stayDates';
import type { Offer } from '../offer.types';
import { Icon } from './Icon';
import { Price } from './Price';
import { PriceBreakdown } from './PriceBreakdown';

type PackageBookingSummaryProps = { readonly offer: Offer | undefined; readonly checkIn: string; readonly checkOut: string; readonly priceOptionKey: string; readonly party?: PartyComposition | undefined; readonly childrenAges?: readonly number[] | undefined; readonly couponCode?: string | undefined };

// The server's words for what lowered the price (the offer, the coupon, or both); empty when nothing did.
function describeDiscountLabel(quote: Extract<StayQuoteView, { readonly status: 'priced' }>): string {
  const byCoupon = quote.coupon?.status === 'applied' && quote.coupon.discountCents > 0 ? t('reservation.packageSummary.byCoupon', { code: quote.coupon.code }) : '';
  const byOffer = quote.offer === null ? '' : t('reservation.packageSummary.byOffer', { name: quote.offer.name });
  return [byOffer, byCoupon].filter((label) => label !== '').join(' + ');
}

// Paid pre-booking: the price is firm and the dates are held; otherwise it is an estimate the team confirms.
function estimateMessageKey(estimate: { readonly isPrepaid: boolean; readonly discountLabel: string }): string {
  const hasDiscount = estimate.discountLabel !== '';
  if (estimate.isPrepaid) return hasDiscount ? 'reservation.packageSummary.priceFirmWithDiscount' : 'reservation.packageSummary.priceFirm';
  return hasDiscount ? 'reservation.packageSummary.estimateWithDiscount' : 'reservation.packageSummary.estimate';
}

// Times of the package and the estimate for the chosen dates/profile (spec 006); the team confirms the final value.
export function PackageBookingSummary({ offer, checkIn, checkOut, priceOptionKey, party, childrenAges, couponCode }: PackageBookingSummaryProps): ReactNode {
  const calendar = useStayCalendar();
  const isPrepaidSite = useIsPrepaidBooking();
  const isComplete = offer !== undefined && checkIn !== '' && party !== undefined && childrenAges !== undefined && childrenAges.length === party.children;
  const quote = useStayQuote(isComplete ? ({
    packageId: offer.id, checkIn, checkOut: checkOut === '' ? null : checkOut, adults: party.adults, childrenAges, hasPet: party.hasPet === true, priceOptionKey: priceOptionKey === '' ? null : priceOptionKey,
    ...(couponCode === undefined || couponCode === '' ? {} : { couponCode }),
  } satisfies StayQuoteBody) : undefined);
  const details = offer?.details;
  if (offer === undefined || details === undefined || offer.packageCategory === undefined) return null;
  const schedule = describeSchedule({ rules: details.booking, kind: offer.packageCategory, translate: t });
  const arrival = parseIso(checkIn);
  // The season's own pricing (when it has one) and the package length the profile price is for.
  const pricing = (arrival === undefined ? undefined : resolveOfferStay({ offer, calendar, date: arrival })?.pricing) ?? details.pricing;
  // The total is the server's; the itemized lines (in the visitor's language) are kept, with an adjustment line when holiday nights or pro rata move the total.
  const itemized = checkIn === '' || quote?.status !== 'priced' ? undefined : estimatePrice({
    pricing, kind: offer.packageCategory, checkIn, checkOut: checkOut === '' ? null : checkOut, optionKey: priceOptionKey === '' ? null : priceOptionKey, party, translate: t, baseNights: details.booking.nights,
  });
  const estimate = quote?.status !== 'priced' ? undefined : {
    totalCents: quote.listPriceCents, finalCents: quote.totalCents, optionLabel: quote.optionLabel, discountLabel: describeDiscountLabel(quote), depositCents: quote.depositCents,
    isPrepaid: isPrepaidSite && quote.isPrepaidBookingEnabled && offer.packageCategory === 'lodging',
    lines: itemized?.lines !== undefined && itemized.lines.length > 0 ? withAdjustmentLine({ lines: itemized.lines, totalCents: quote.listPriceCents, translate: t }) : undefined,
  };
  if (schedule === '' && estimate === undefined) return null;
  return (
    <p className="portal-note package-summary" role="status">
      <Icon name="clock" />
      <span>
        {schedule}
        {schedule !== '' && estimate !== undefined ? ' · ' : ''}
        {estimate === undefined ? null : <>
          {tNodes(estimateMessageKey(estimate), {
            total: <strong><Price cents={estimate.totalCents} /></strong>,
            discounted: <strong><Price cents={estimate.finalCents} /></strong>,
            deposit: <strong><Price cents={estimate.depositCents} /></strong>,
          }, { option: estimate.optionLabel === null ? '' : ` (${estimate.optionLabel})`, label: estimate.discountLabel })}
          {estimate.lines !== undefined && estimate.lines.length > 0 ? <PriceBreakdown lines={estimate.lines} totalCents={estimate.totalCents} /> : null}</>}
      </span>
    </p>
  );
}
