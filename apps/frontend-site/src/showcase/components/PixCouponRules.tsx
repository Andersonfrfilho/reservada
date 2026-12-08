// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';

// The Pix discount works as a coupon only a Pix payment can use: these are the rules the server really applies
// (`ReservationChargeService.ensureCharge`: Pix charge of the stay, on the amount charged now; each change of way to pay recalculates it).
export function PixCouponRules({ percent }: { readonly percent: number }): ReactNode {
  if (percent <= 0) return null;
  return (
    <details className="pix-rules">
      <summary>{t('payment.pixRules.title')}</summary>
      <ul>
        {(['onlyPix', 'amount', 'switch', 'stack', 'deposit'] as const).map((key) => <li key={key}>{t(`payment.pixRules.${key}`, { percent })}</li>)}
      </ul>
    </details>
  );
}
