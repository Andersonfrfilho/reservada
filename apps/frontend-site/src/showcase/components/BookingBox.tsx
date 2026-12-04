// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { CampaignOfferPrice } from '../../campaign/CampaignOfferPrice';
import { t } from '../../i18n/messages';
import { useBooking } from '../BookingContext';
import type { Offer } from '../offer.types';
import { DistanceWidget } from './DistanceWidget';
import { eventDefaultGuests } from '../../lib/party';
import { Icon } from './Icon';
import { OfferPrimaryAction } from './OfferPrimaryAction';
import { PaymentInfo } from './PaymentInfo';
import { WhatsAppAlt } from './WhatsAppAlt';
import { Price } from './Price';

// the prototype bookingHtml.
export function BookingBox({ offer }: { readonly offer: Offer }): ReactNode {
  const { openQuote } = useBooking();
  const isHouse = offer.kind === 'lodging' && offer.isWholeHouse;
  return (
    <aside className="booking-box" aria-label={t('showcase.booking.pricesLabel')}>
      <ul className="booking-prices">
        {offer.prices.map((price) => (
          <li key={`${price.label}-${price.value}`}><span>{price.label}<small>{price.note}</small></span><strong>{price.cents === undefined ? price.value : <Price cents={price.cents} />}</strong></li>
        ))}
      </ul>
      {offer.kind !== 'restaurant' && <CampaignOfferPrice priceCents={offer.priceCents} />}
      <div className="booking-actions">
        {offer.kind === 'lodging' ? (
          // The prototype's primaryCtaHref: the availability section of the landing page with this unit picked.
          <Link className="btn btn-primary" to={{ pathname: '/', search: `?unidade=${encodeURIComponent(offer.id)}`, hash: '#disponibilidade' }}>
            <Icon name="calendar" /><span>{t('showcase.booking.seeDates')}</span>
          </Link>
        ) : <OfferPrimaryAction offer={offer} />}
        <WhatsAppAlt />
      </div>
      {isHouse && (
        <button type="button" className="btn btn-ghost" onClick={() => openQuote({ kind: 'lodging', packageId: offer.id })}>
          <Icon name="edit" /><span>{t('showcase.booking.otherDates')}</span>
        </button>
      )}
      {/* Priced events are booked and paid online ("Reservar data"); a quote only when the event has no price. */}
      {offer.kind === 'event' && offer.priceCents === undefined && (
        <button type="button" className="btn btn-ghost" onClick={() => openQuote({ kind: 'event', packageId: offer.id, guests: eventDefaultGuests(offer.capacity) })}>
          <Icon name="edit" /><span>{t('showcase.booking.requestQuote')}</span>
        </button>
      )}
      {offer.kind === 'event' && <p className="portal-note"><Icon name="clock" /><span>{t('showcase.booking.eventContractNote')}</span></p>}
      <p className="booking-hint">{t('showcase.booking.hint')}</p>
      <PaymentInfo />
      <DistanceWidget />
    </aside>
  );
}
