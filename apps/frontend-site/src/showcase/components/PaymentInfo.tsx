// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { PaymentMethodIcon, useKnownPaymentMethods } from '../../components/PaymentMethods';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';

// Nothing is paid on the site: the accepted methods (company data) are listed and the team agrees on it after confirming.
export function PaymentInfo(): ReactNode {
  const methods = useKnownPaymentMethods();
  return (
    <>
      {methods.length > 0 && (
        <ul className="pay-methods" aria-label={t('site.payment.title')}>
          {methods.map((method) => <li key={method}><PaymentMethodIcon method={method} /><span>{t(`site.payment.${method}`)}</span></li>)}
        </ul>
      )}
      <p className="pay-note"><Icon name="wallet" /><span>{t('reservation.payment.agreedWithTeam')}</span></p>
    </>
  );
}
