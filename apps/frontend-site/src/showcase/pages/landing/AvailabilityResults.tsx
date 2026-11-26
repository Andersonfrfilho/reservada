// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useBooking } from '../../BookingContext';
import { CardCarousel } from '../../components/CardCarousel';
import { Icon } from '../../components/Icon';
import { PillList } from '../../components/PillList';
import { WhatsAppAlt } from '../../components/WhatsAppAlt';
import type { DateRange } from '../../hooks/useDateRange';
import type { Offer } from '../../offer.types';
import { formatDayMonth, formatGuestsLabel, toIso } from '../../stayDates';
import { priceStay } from './availabilityPricing';

const MAX_CARD_PILLS = 4;

type AvailabilityResultsProps = {
  readonly offers: readonly Offer[];
  readonly range: DateRange;
  readonly adults: number;
  readonly childCount: number;
};

// docs/preview/assets/availability-cards.js, same markup. The units come from the catalog and every one that fits the
// group is listed: Pacote A has no live availability check, so "Reservar agora" opens a pre-reservation the team confirms.
export function AvailabilityResults({ offers, range, adults, childCount }: AvailabilityResultsProps): ReactNode {
  const { openBooking } = useBooking();
  const { checkIn, checkOut } = range;
  if (checkIn === undefined || checkOut === undefined) {
    return <div className="availability-results"><p className="availability-empty"><Icon name="calendar" /><span>Escolha a data de entrada e a de saída.</span></p></div>;
  }
  const guests = adults + childCount;
  const fitting = offers.filter((offer) => offer.capacity === 0 || offer.capacity >= guests);
  if (fitting.length === 0) {
    return <div className="availability-results"><p className="availability-empty"><Icon name="calendar" /><span>Nenhuma opção comporta esse grupo. Que tal falar pelo chat?</span></p></div>;
  }
  const title = fitting.length === 1 ? '1 opção livre' : `${fitting.length} opções livres`;
  return (
    <div className="availability-results" aria-live="polite">
      <header className="results-head">
        <h3><Icon name="check-circle" /><span>{title}</span></h3>
        <p>{formatDayMonth(checkIn)} a {formatDayMonth(checkOut)} · {formatGuestsLabel(adults, childCount)}</p>
      </header>
      {fitting.map((offer) => {
        const href = `/detalhe?id=${encodeURIComponent(offer.id)}`;
        const pricing = priceStay({ offer, checkIn, checkOut });
        return (
          <article key={offer.id} className="offer-card result-offer">
            <CardCarousel offer={offer} href={href} />
            <div className="offer-body">
              <span className="offer-eyebrow">{offer.eyebrow}</span>
              <h3><Link to={href}>{offer.title}</Link></h3>
              <p className="offer-summary offer-summary-short">{offer.summary}</p>
              <PillList pills={offer.pills.slice(0, MAX_CARD_PILLS)} />
              <div className="offer-foot">
                <p className="offer-price"><small>{pricing.caption}</small><strong>{pricing.value}</strong><span>{pricing.note}</span></p>
                <div className="offer-actions">
                  <button type="button" className="btn btn-primary btn-small" onClick={() => openBooking({ kind: 'lodging', packageId: offer.id, checkIn: toIso(checkIn), checkOut: toIso(checkOut), guests })}>
                    <Icon name={pricing.action === 'book' ? 'key' : 'edit'} /><span>{pricing.action === 'book' ? 'Reservar agora' : 'Pedir orçamento'}</span>
                  </button>
                  <Link className="btn btn-ghost btn-small" to={href}><Icon name="arrow-right" /><span>Detalhes</span></Link>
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
