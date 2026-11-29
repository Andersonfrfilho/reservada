// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useSitePhotos, useSitePresentation } from '../../../context/SiteContext';
import { useBooking } from '../../BookingContext';
import { Icon } from '../../components/Icon';
import { PhotoImage } from '../../components/PhotoImage';
import { OfferCard } from '../../components/OfferCard';
import { WhatsAppAlt } from '../../components/WhatsAppAlt';
import type { Offer } from '../../offer.types';

function toSlug(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// `/?pacote=<id or title slug>#eventos` (a note link) puts that package first among the cards, highlighted and in view.
function pickLinkedOffer(params: { readonly offers: readonly Offer[]; readonly value: string | null }): Offer | undefined {
  const value = params.value?.trim().toLowerCase();
  if (!value) return undefined;
  return params.offers.find((offer) => offer.id.toLowerCase() === value || toSlug(offer.title) === toSlug(value));
}

const DEFAULT_EYEBROW = 'Eventos';
const DEFAULT_TITLE = 'Espaço para eventos';
const DEFAULT_CTA_LABEL = 'Conheça a disponibilidade';
const DEFAULT_PACKAGES_TITLE = 'Pacotes de evento';
const DEFAULT_HIGHLIGHT_ICON = 'check-circle';

// Everything in the header comes from the company's data (Painel > Site); every event package is listed here, none behind a "see more".
export function EventsSection({ offers }: { readonly offers: readonly Offer[] }): ReactNode {
  const { openBooking, openVisit } = useBooking();
  const { eventSpace } = useSitePresentation();
  const sidePhoto = useSitePhotos().gallery[0];
  const [searchParams] = useSearchParams();
  const linkedOffer = pickLinkedOffer({ offers, value: searchParams.get('pacote') });
  const linkedId = linkedOffer?.id;
  const cards = linkedOffer === undefined ? offers : [linkedOffer, ...offers.filter((offer) => offer.id !== linkedOffer.id)];
  useEffect(() => {
    if (linkedId === undefined) return undefined;
    const frame = requestAnimationFrame(() => document.getElementById(`pacote-${linkedId}`)?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [linkedId]);
  const ctaLabel = eventSpace.ctaLabel === '' ? DEFAULT_CTA_LABEL : eventSpace.ctaLabel;
  return (
    <section className="section" id="eventos">
      <div className="split is-reverse">
        <div data-reveal="" data-preview-field="eventSpace">
          <span className="eyebrow-dark event-eyebrow">{eventSpace.eyebrow === '' ? DEFAULT_EYEBROW : eventSpace.eyebrow}</span>
          <h2>{eventSpace.title === '' ? DEFAULT_TITLE : eventSpace.title}</h2>
          {eventSpace.subtitle !== '' && <p className="event-subtitle">{eventSpace.subtitle}</p>}
          {eventSpace.spaces.length > 0 && (
            <ul className="event-spaces">
              {eventSpace.spaces.map((space) => (
                <li key={space.name} className="event-space-card"><strong>{space.name}</strong>{space.description !== '' && <span>{space.description}</span>}</li>
              ))}
            </ul>
          )}
          {eventSpace.highlights.length > 0 && (
            <ul className="icon-list">
              {eventSpace.highlights.map((highlight) => <li key={highlight.label}><Icon name={highlight.icon ?? DEFAULT_HIGHLIGHT_ICON} />{highlight.label}</li>)}
            </ul>
          )}
          <div className="button-row">
            {eventSpace.isVisitRequestEnabled
              ? <button type="button" className="btn btn-primary" onClick={openVisit}><Icon name="calendar" />{ctaLabel}</button>
              : <button type="button" className="btn btn-primary" onClick={() => openBooking({ kind: 'event' })}><Icon name="calendar" />Reservar data</button>}
            <WhatsAppAlt />
          </div>
          <p className="booking-hint">{eventSpace.ctaHelp === '' ? 'Reserve aqui em poucos passos — ou fale com a gente no WhatsApp.' : eventSpace.ctaHelp}</p>
        </div>
        {sidePhoto !== undefined && (
          <div className="media media-tall" data-reveal="">
            <PhotoImage src={sidePhoto} alt="" loading="lazy" decoding="async" />
          </div>
        )}
      </div>
      <h3 className="offer-subhead" data-reveal="">{eventSpace.packagesTitle === '' ? DEFAULT_PACKAGES_TITLE : eventSpace.packagesTitle}</h3>
      <div className="offer-grid">
        {cards.map((offer) => <OfferCard key={offer.id} offer={offer} variant="compact" isHighlighted={offer.id === linkedId} />)}
      </div>
    </section>
  );
}
