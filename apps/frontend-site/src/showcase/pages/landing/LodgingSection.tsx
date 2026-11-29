// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../../i18n/messages';
import { useSitePresentation } from '../../../context/SiteContext';
import { Icon } from '../../components/Icon';
import { OfferCard } from '../../components/OfferCard';
import { SeeAllLink } from '../../components/SeeAllLink';
import type { Offer } from '../../offer.types';

const LANDING_CARD_LIMIT = 3;
const MAXIMUM_COUNT_WORD = 10;

// Generic default heading (counts the catalog's lodging packages); the company's own `lodging.title` replaces it.
function headingFor(count: number): string {
  const word = count <= MAXIMUM_COUNT_WORD ? t(`landing.lodging.countWord.${count}`) : String(count);
  return t('landing.lodging.heading', { count, word });
}

export function LodgingSection({ offers }: { readonly offers: readonly Offer[] }): ReactNode {
  const [featured, ...others] = offers;
  const { stay: { checkIn, checkOut, breakfast }, eventSpace, lodging } = useSitePresentation();
  const hasStayTimes = checkIn !== '' && checkOut !== '';
  return (
    <section className="section" id="hospedagem">
      <div className="section-head" data-reveal="">
        <span className="eyebrow-dark">{t('landing.lodging.eyebrow')}</span>
        <h2>{lodging.title === '' ? headingFor(offers.length) : lodging.title}</h2>
        {(hasStayTimes || breakfast !== '' || eventSpace.hours !== '') && (
          <ul className="fact-row" data-preview-field="stay">
            {hasStayTimes && <li><Icon name="key" />{t('landing.lodging.stayTimes', { checkIn, checkOut })}</li>}
            {breakfast !== '' && <li><Icon name="coffee" />{breakfast}</li>}
            {eventSpace.hours !== '' && <li><Icon name="home" />{eventSpace.hours}</li>}
          </ul>
        )}
      </div>
      <div id="houseOffer">{featured !== undefined && <OfferCard offer={featured} variant="feature" />}</div>
      {others.length > 0 && (
        <>
          <h3 className="offer-subhead" data-reveal="">{t('landing.lodging.others')}</h3>
          <div className="offer-grid">
            {others.slice(0, LANDING_CARD_LIMIT).map((offer) => <OfferCard key={offer.id} offer={offer} variant="compact" />)}
          </div>
        </>
      )}
      <SeeAllLink type="hospedagem" count={offers.length} />
    </section>
  );
}
