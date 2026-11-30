// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSitePresentation } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { BrandIcon } from './BrandIcon';

// Fixed catalog (keys match the API's PAYMENT_METHOD_KEYS); an unknown key from an older payload is skipped.
const METHOD_ICONS: Readonly<Record<string, string>> = { debit: 'debit-card', credit: 'credit-card', cash: 'banknote', 'bank-transfer': 'landmark', boleto: 'barcode' };

export function useKnownPaymentMethods(): readonly string[] {
  const { paymentMethods } = useSitePresentation();
  return paymentMethods.filter((key) => key === 'pix' || key in METHOD_ICONS);
}

export function PaymentMethodIcon({ method }: { readonly method: string }): ReactNode {
  return method === 'pix' ? <BrandIcon brand="pix" /> : <Icon name={METHOD_ICONS[method] ?? 'credit-card'} />;
}

export function PaymentMethods(): ReactNode {
  const known = useKnownPaymentMethods();
  if (known.length === 0) return null;
  return (
    <div className="footer-group" data-preview-field="paymentMethods">
      <h2 className="footer-group-title">{t('site.payment.title')}</h2>
      <ul className="footer-links">
        {known.map((key) => (
          <li key={key} className="footer-pay">
            <PaymentMethodIcon method={key} />
            <span>{t(`site.payment.${key}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
