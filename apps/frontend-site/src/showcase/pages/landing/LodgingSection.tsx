// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from '../../components/Icon';
import { OfferCard } from '../../components/OfferCard';
import { SeeAllLink } from '../../components/SeeAllLink';
import type { Offer } from '../../offer.types';

const LANDING_CARD_LIMIT = 3;
const COUNT_WORDS = ['Nenhum', 'Um', 'Dois', 'Três', 'Quatro', 'Cinco', 'Seis', 'Sete', 'Oito', 'Nove', 'Dez'];

// The prototype heading counts its six units ("Seis jeitos de ficar"); here it counts the catalog's lodging packages.
function headingFor(count: number): string {
  const word = COUNT_WORDS[count] ?? String(count);
  return count === 1 ? `${word} jeito de ficar` : `${word} jeitos de ficar`;
}

export function LodgingSection({ offers }: { readonly offers: readonly Offer[] }): ReactNode {
  const [featured, ...others] = offers;
  return (
    <section className="section" id="hospedagem">
      <div className="section-head" data-reveal="">
        <span className="eyebrow-dark">Hospedagem</span>
        <h2>{headingFor(offers.length)}</h2>
        <ul className="fact-row">
          <li><Icon name="key" />Chalés: check-in 14h · check-out 11h</li>
          <li><Icon name="coffee" />Café colonial nos chalés</li>
          <li><Icon name="home" />Casa da Roça: sex 10h → dom 18h</li>
        </ul>
      </div>
      <div id="houseOffer">{featured !== undefined && <OfferCard offer={featured} variant="feature" />}</div>
      {others.length > 0 && (
        <>
          <h3 className="offer-subhead" data-reveal="">Chalés</h3>
          <div className="offer-grid">
            {others.slice(0, LANDING_CARD_LIMIT).map((offer) => <OfferCard key={offer.id} offer={offer} variant="compact" />)}
          </div>
        </>
      )}
      <SeeAllLink type="hospedagem" count={offers.length} />
    </section>
  );
}
