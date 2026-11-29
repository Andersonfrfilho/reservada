// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { Icon } from './Icon';

// Nothing is paid on the site and the company has not published its payment methods: the team agrees on it after confirming.
export function PaymentInfo(): ReactNode {
  return <p className="pay-note"><Icon name="wallet" /><span>{t('reservation.payment.agreedWithTeam')}</span></p>;
}
