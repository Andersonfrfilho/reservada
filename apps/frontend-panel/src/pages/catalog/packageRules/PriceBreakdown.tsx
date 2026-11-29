// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { PriceLine } from '../../../../../api/src/shared/booking/packageBookingRules';
import { formatCents } from '@/lib/format';

type PriceBreakdownProps = { readonly lines: readonly PriceLine[]; readonly totalCents: number };

// Label left, value right, a divider before the total: the same lines the robot and the site show.
export function PriceBreakdown({ lines, totalCents }: PriceBreakdownProps): ReactNode {
  return (
    <dl className="price-breakdown">
      {lines.map((line, index) => (
        <div className="price-breakdown-row" key={index}><dt>{line.label}</dt><dd>{formatCents(line.cents)}</dd></div>
      ))}
      <div className="price-breakdown-row price-breakdown-total"><dt>Total</dt><dd>{formatCents(totalCents)}</dd></div>
    </dl>
  );
}
