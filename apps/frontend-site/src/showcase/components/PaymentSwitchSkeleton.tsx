// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';

// Holds the place of the payment area (QR code / form / boleto) while a swap of the way to pay makes the new charge: same height as the real thing, so nothing jumps.
export function PaymentSwitchSkeleton(): ReactNode {
  return (
    <div className="payment-switch-skeleton" role="status" aria-busy="true">
      <span className="sr-only">{t('payment.switch.busy')}</span>
      <i className="skeleton skeleton-pay-title" aria-hidden="true" />
      <i className="skeleton skeleton-pay-body" aria-hidden="true" />
      <i className="skeleton skeleton-pay-line" aria-hidden="true" />
    </div>
  );
}
