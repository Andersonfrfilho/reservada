// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, type ReactNode } from 'react';

import type { BookedRange } from '../../api/types';
import { describePriceDifference, estimateStayCents } from '../../lib/rescheduleRules';
import { t } from '../../i18n/messages';
import { expandBookedRanges } from '../bookedNights';
import type { DateRange } from '../hooks/dateRange.types';
import { tNodes } from '../../i18n/tNodes';
import type { Offer } from '../offer.types';
import { formatRangeLabel, parseIso } from '../stayDates';
import { DateRangePicker } from './DateRangePicker';
import { Icon } from './Icon';

type RescheduleStayFieldsProps = {
  readonly current: { readonly checkIn: string; readonly checkOut: string };
  readonly offer: Offer | undefined;
  readonly occupiedRanges: readonly BookedRange[];
  readonly range: DateRange;
  readonly onChange: (range: DateRange) => void;
};

export function RescheduleStayFields({ current, offer, occupiedRanges, range, onChange }: RescheduleStayFieldsProps): ReactNode {
  const blockedDays = useMemo(() => expandBookedRanges(occupiedRanges), [occupiedRanges]);
  const currentStart = parseIso(current.checkIn);
  const currentEnd = parseIso(current.checkOut);
  const difference = range.checkIn !== undefined && range.checkOut !== undefined && currentStart !== undefined && currentEnd !== undefined
    ? describePriceDifference({
      currentCents: estimateStayCents({ offer, checkIn: currentStart, checkOut: currentEnd }),
      nextCents: estimateStayCents({ offer, checkIn: range.checkIn, checkOut: range.checkOut }),
    })
    : undefined;
  return (
    <>
      <p className="reschedule-current"><Icon name="calendar" /><span>{tNodes('reservation.reschedule.now', { value: <strong>{formatRangeLabel(currentStart, currentEnd)}</strong> })}</span></p>
      <div className="form-field">
        <DateRangePicker id="rescheduleDates" label={t('reservation.reschedule.newDates')} range={range} blockedDays={blockedDays} isCompact onChange={onChange} />
      </div>
      {difference !== undefined && <p className={`reschedule-price is-${difference.tone}`} role="status"><Icon name="receipt" /><span>{difference.label}</span></p>}
    </>
  );
}
