// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { describeSchedule, estimatePrice } from '../../../../api/src/shared/booking/packageBookingRules';
import { formatBrl } from '../buildOffers';
import type { Offer } from '../offer.types';
import { Icon } from './Icon';

type PackageBookingSummaryProps = { readonly offer: Offer | undefined; readonly checkIn: string; readonly checkOut: string; readonly priceOptionKey: string; readonly discountPercent?: number | undefined };

// Times of the package and the estimate for the chosen dates/profile (spec 006); the team confirms the final value.
export function PackageBookingSummary({ offer, checkIn, checkOut, priceOptionKey, discountPercent }: PackageBookingSummaryProps): ReactNode {
  const details = offer?.details;
  if (offer === undefined || details === undefined || offer.packageCategory === undefined) return null;
  const schedule = describeSchedule({ rules: details.booking, kind: offer.packageCategory });
  const estimate = checkIn === '' ? undefined : estimatePrice({
    pricing: details.pricing, kind: offer.packageCategory, checkIn, checkOut: checkOut === '' ? null : checkOut, optionKey: priceOptionKey === '' ? null : priceOptionKey,
  });
  if (schedule === '' && estimate === undefined) return null;
  return (
    <p className="portal-note package-summary" role="status">
      <Icon name="clock" />
      <span>
        {schedule}
        {schedule !== '' && estimate !== undefined ? ' · ' : ''}
        {estimate === undefined ? null : <>Estimativa <strong>{formatBrl(estimate.totalCents)}</strong>{estimate.optionLabel === null ? '' : ` (${estimate.optionLabel})`}
          {discountPercent === undefined ? '' : <>, com {discountPercent}% de desconto <strong>{formatBrl(Math.round(estimate.totalCents * (100 - discountPercent) / 100))}</strong></>}, a equipe confirma o valor</>}
      </span>
    </p>
  );
}
