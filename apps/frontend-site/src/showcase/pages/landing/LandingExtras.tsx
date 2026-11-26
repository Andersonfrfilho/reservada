// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { DistanceWidget } from '../../components/DistanceWidget';
import { Icon } from '../../components/Icon';
import { PaymentInfo } from '../../components/PaymentInfo';
import { useSiteIdentity } from '../../../context/SiteContext';
import { useSiteLocation } from '../../hooks/useSiteLocation';

export function PaymentSection(): ReactNode {
  return (
    <section className="section" id="pagamento" aria-labelledby="payment-title">
      <div className="section-head" data-reveal="">
        <span className="eyebrow-dark">Pagamento</span>
        <h2 id="payment-title">Formas de pagamento</h2>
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
        <h3 id="location-title"><Icon name="map-pin" />Como chegar</h3>
        {placeLabel !== '' && <p>{placeLabel}</p>}
        <DistanceWidget />
      </div>
    </section>
  );
}
