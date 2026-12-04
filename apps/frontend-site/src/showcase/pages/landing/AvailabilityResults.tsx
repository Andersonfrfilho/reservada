// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../../../i18n/messages';
import { useBooking } from '../../BookingContext';
import { CardCarousel } from '../../components/CardCarousel';
import { Icon } from '../../components/Icon';
import { PillList } from '../../components/PillList';
import { WhatsAppAlt } from '../../components/WhatsAppAlt';
import type { DateRange } from '../../hooks/dateRange.types';
import { useStayCalendar } from '../../hooks/useStayCalendar';
import type { Offer } from '../../offer.types';
import { formatDayMonth, formatGuestsLabel, toIso } from '../../stayDates';
import { CampaignStayOffer } from '../../../campaign/CampaignStayOffer';
import { priceStay } from './availabilityPricing';
import { Price } from '../../components/Price';

const MAX_CARD_PILLS = 4;
const MAX_STAGGER_INDEX = 5;

function staggerStyle(index: number): CSSProperties {
  return { '--stagger-index': Math.min(index, MAX_STAGGER_INDEX) } as CSSProperties;
}

type AvailabilityResultsProps = {
  readonly offers: readonly Offer[];
  readonly range: DateRange;
  readonly adults: number;
  readonly childCount: number;
  readonly occupiedIds: ReadonlySet<string>;
  readonly preferredId?: string;
};

// the prototype, same markup. The units come from the catalog and every one that fits the
// group is listed: Pacote A has no live availability check, so "Reservar agora" opens a pre-reservation the team confirms.
export function AvailabilityResults({ offers, range, adults, childCount, occupiedIds, preferredId }: AvailabilityResultsProps): ReactNode {
  const { openBooking, openQuote } = useBooking();
  const stayCalendar = useStayCalendar();
  const { checkIn, checkOut } = range;
  if (checkIn === undefined || checkOut === undefined) {
    return <div className="availability-results"><p className="availability-empty"><Icon name="calendar" /><span>{t('landing.results.pickDates')}</span></p></div>;
  }
  const guests = adults + childCount;
  const missed = preferredId !== undefined ? offers.find((offer) => offer.id === preferredId && (occupiedIds.has(offer.id) || (offer.capacity !== 0 && offer.capacity < guests))) : undefined;
  const fitting = offers
    .filter((offer) => (offer.capacity === 0 || offer.capacity >= guests) && !occupiedIds.has(offer.id))
    .sort((first, second) => Number(second.id === preferredId) - Number(first.id === preferredId));
  if (fitting.length === 0) {
    return <div className="availability-results"><p className="availability-empty"><Icon name="calendar" /><span>{t('landing.results.noneFree')}</span></p></div>;
  }
  return (
    <div key={`${toIso(checkIn)}|${toIso(checkOut)}|${guests}`} className="availability-results stagger-in" aria-live="polite">
      <header className="results-head" style={staggerStyle(0)}>
        <h3><Icon name="calendar" /><span>{t('landing.results.title')}</span></h3>
        <p>{t('landing.results.summary', { from: formatDayMonth(checkIn), to: formatDayMonth(checkOut), guests: formatGuestsLabel(adults, childCount) })}</p>
      </header>
      {missed !== undefined && <p className="availability-empty"><Icon name="calendar" /><span>{t('landing.results.missed', { title: missed.title })}</span></p>}
      {fitting.map((offer, index) => {
        const href = `/detalhe?id=${encodeURIComponent(offer.id)}`;
        const pricing = priceStay({ offer, checkIn, checkOut, calendar: stayCalendar });
        return (
          <article key={offer.id} className={`offer-card result-offer${offer.id === preferredId ? ' is-preferred' : ''}`} style={staggerStyle(index + 1)}>
            <CardCarousel offer={offer} href={href} />
            <div className="offer-body">
              <span className="offer-eyebrow">{offer.eyebrow}</span>
              <h3><Link to={href}>{offer.title}</Link></h3>
              <p className="offer-summary offer-summary-short">{offer.summary}</p>
              <PillList pills={offer.pills} maxVisible={MAX_CARD_PILLS} />
              <div className="offer-foot">
                <p className="offer-price"><small>{pricing.caption}</small><strong>{pricing.cents === undefined ? pricing.value : <Price cents={pricing.cents} />}</strong><span>{pricing.note}</span></p>
                {pricing.action === 'book' && <CampaignStayOffer stayCents={pricing.cents} nights={pricing.nights} checkIn={checkIn} />}
                <div className="offer-actions">
                  {pricing.action === 'unavailable'
                    ? <Link className="btn btn-primary btn-small" to={href}><Icon name="calendar" /><span>{t('landing.results.otherDates')}</span></Link>
                    : (
                      <button type="button" className="btn btn-primary btn-small" onClick={() => (pricing.action === 'book'
                        ? openBooking({ kind: 'lodging', packageId: offer.id, checkIn: toIso(checkIn), checkOut: toIso(checkOut), guests, adults, children: childCount })
                        : openQuote({ kind: 'lodging', packageId: offer.id, checkIn: toIso(checkIn), checkOut: toIso(checkOut), guests, adults, children: childCount }))}>
                        <Icon name={pricing.action === 'book' ? 'key' : 'edit'} /><span>{pricing.action === 'book' ? t('landing.results.bookNow') : t('landing.results.requestQuote')}</span>
                      </button>
                    )}
                  <Link className="btn btn-ghost btn-small" to={href}><Icon name="arrow-right" /><span>{t('landing.results.details')}</span></Link>
                  <WhatsAppAlt />
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
