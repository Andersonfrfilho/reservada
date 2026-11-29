// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../../i18n/messages';
import { DistanceWidget } from '../../components/DistanceWidget';
import { LocationMap } from '../../components/LocationMap';
import { Icon } from '../../components/Icon';
import { PaymentInfo } from '../../components/PaymentInfo';
import { useSiteIdentity, useSitePresentation } from '../../../context/SiteContext';
import { useSiteLocation } from '../../hooks/useSiteLocation';

export function PaymentSection(): ReactNode {
  return (
    <section className="section" id="pagamento" aria-labelledby="payment-title">
      <div className="section-head" data-reveal="">
        <span className="eyebrow-dark">{t('landing.extras.paymentEyebrow')}</span>
        <h2 id="payment-title">{t('landing.extras.paymentTitle')}</h2>
      </div>
      <div data-reveal=""><PaymentInfo /></div>
    </section>
  );
}

export function LocationSection(): ReactNode {
  const location = useSiteLocation();
  const { placeLabel } = useSiteIdentity();
  if (location === undefined) return null;
  return (
    <section className="section" id="como-chegar" aria-labelledby="location-title">
      <div className="location-card" data-reveal="">
        <h3 id="location-title"><Icon name="map-pin" />{t('landing.extras.howToGetThere')}</h3>
        {placeLabel !== '' && <p>{placeLabel}</p>}
        <DistanceWidget />
        <LocationMap />
      </div>
    </section>
  );
}

export function ValuesSection(): ReactNode {
  const { values } = useSitePresentation();
  if (values.length === 0) return null;
  return (
    <section className="section section-teal on-dark" id="sustentabilidade" data-preview-field="values">
      <div className="section-head" data-reveal="">
        <span className="eyebrow">{t('landing.extras.valuesEyebrow')}</span>
        <h2>{t('landing.extras.valuesTitle')}</h2>
      </div>
      <div className="values">
        {values.map((value) => (
          <article key={value.title} data-reveal="">
            <span className="value-icon"><Icon name={value.icon ?? 'sparkles'} /></span>
            <h3>{value.title}</h3>
            <p>{value.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
