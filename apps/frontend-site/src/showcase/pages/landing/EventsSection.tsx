// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useSitePhotos } from '../../../context/SiteContext';
import { useBooking } from '../../BookingContext';
import { Icon } from '../../components/Icon';
import { PhotoImage } from '../../components/PhotoImage';
import { OfferCard } from '../../components/OfferCard';
import { SeeAllLink } from '../../components/SeeAllLink';
import { WhatsAppAlt } from '../../components/WhatsAppAlt';
import type { Offer } from '../../offer.types';

const LANDING_CARD_LIMIT = 3;

function toSlug(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// `/?pacote=<id or title slug>#eventos` (a note link) puts that package first among the cards, highlighted and in view.
function pickLinkedOffer(params: { readonly offers: readonly Offer[]; readonly value: string | null }): Offer | undefined {
  const value = params.value?.trim().toLowerCase();
  if (!value) return undefined;
  return params.offers.find((offer) => offer.id.toLowerCase() === value || toSlug(offer.title) === toSlug(value));
}

export function EventsSection({ offers }: { readonly offers: readonly Offer[] }): ReactNode {
  const { openBooking } = useBooking();
  const sidePhoto = useSitePhotos().gallery[0];
  const [searchParams] = useSearchParams();
  const linkedOffer = pickLinkedOffer({ offers, value: searchParams.get('pacote') });
  const linkedId = linkedOffer?.id;
  const cards = linkedOffer === undefined ? offers.slice(0, LANDING_CARD_LIMIT) : [linkedOffer, ...offers.filter((offer) => offer.id !== linkedOffer.id).slice(0, LANDING_CARD_LIMIT - 1)];
  useEffect(() => {
    if (linkedId === undefined) return undefined;
    const frame = requestAnimationFrame(() => document.getElementById(`pacote-${linkedId}`)?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [linkedId]);
  const largest = offers.reduce((maximum, offer) => Math.max(maximum, offer.capacity), 0);
  return (
    <section className="section" id="eventos">
      <div className="split is-reverse">
        <div data-reveal="">
          <span className="eyebrow-dark">Casamentos e eventos</span>
          <h2>O seu dia, no seu ritmo</h2>
          <ul className="icon-list">
            <li><Icon name="users" />Até {largest > 0 ? largest : 200} pessoas</li>
            <li><Icon name="heart" />Casamentos, festas e encontros</li>
            <li><Icon name="tent" />O espaço inteiro só para você</li>
            <li><Icon name="handshake" />Equipe própria do início ao fim</li>
          </ul>
          <div className="button-row">
            <button type="button" className="btn btn-primary" onClick={() => openBooking({ kind: 'event' })}><Icon name="calendar" />Reservar data</button>
            <WhatsAppAlt />
          </div>
          <p className="booking-hint">Reserve aqui em poucos passos — ou fale com a gente no WhatsApp.</p>
        </div>
        {sidePhoto !== undefined && (
          <div className="media media-tall" data-reveal="">
            <PhotoImage src={sidePhoto} alt="" loading="lazy" decoding="async" />
          </div>
        )}
      </div>
      <h3 className="offer-subhead" data-reveal="">Pacotes de evento</h3>
      <div className="offer-grid">
        {cards.map((offer) => <OfferCard key={offer.id} offer={offer} variant="compact" isHighlighted={offer.id === linkedId} />)}
      </div>
      <SeeAllLink type="eventos" count={offers.length} />
    </section>
  );
}
