// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { DistanceWidget } from '../../components/DistanceWidget';
import { Icon } from '../../components/Icon';
import { PaymentInfo } from '../../components/PaymentInfo';
import { useSiteIdentity } from '../../../context/SiteContext';
import { useSiteLocation } from '../../hooks/useSiteLocation';

const VALUES = [
  { icon: 'leaf', title: 'Sustentabilidade', text: 'Energia solar, reúso de água e horta orgânica.' },
  { icon: 'accessibility', title: 'Acessibilidade', text: 'Chalé adaptado e caminhos nivelados.' },
  { icon: 'handshake', title: 'Comunidade', text: 'Produtores e equipe da região.' },
] as const;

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

export function ValuesSection(): ReactNode {
  return (
    <section className="section section-teal on-dark" id="sustentabilidade">
      <div className="section-head" data-reveal="">
        <span className="eyebrow">O que nos move</span>
        <h2>Cuidar do lugar e de quem vive nele</h2>
      </div>
      <div className="values">
        {VALUES.map((value) => (
          <article key={value.title} data-reveal="">
            <span className="value-icon"><Icon name={value.icon} /></span>
            <h3>{value.title}</h3>
            <p>{value.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
