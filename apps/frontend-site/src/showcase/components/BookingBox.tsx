// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { CampaignOfferPrice } from '../../campaign/CampaignOfferPrice';
import { useBooking } from '../BookingContext';
import type { Offer } from '../offer.types';
import { DistanceWidget } from './DistanceWidget';
import { eventDefaultGuests } from '../../lib/party';
import { Icon } from './Icon';
import { OfferPrimaryAction } from './OfferPrimaryAction';
import { PaymentInfo } from './PaymentInfo';
import { WhatsAppAlt } from './WhatsAppAlt';

const EVENT_CONTRACT_NOTE = 'A data fica confirmada com o sinal pago e o contrato assinado: a equipe combina o contrato com você.';

// the prototype bookingHtml.
export function BookingBox({ offer }: { readonly offer: Offer }): ReactNode {
  const { openQuote } = useBooking();
  const isHouse = offer.kind === 'lodging' && offer.eyebrow === 'Casa inteira';
  return (
    <aside className="booking-box" aria-label="Valores e reserva">
      <ul className="price-list">
        {offer.prices.map((price) => (
          <li key={`${price.label}-${price.value}`}><span>{price.label}<small>{price.note}</small></span><strong>{price.value}</strong></li>
        ))}
      </ul>
      {offer.kind !== 'restaurant' && <CampaignOfferPrice priceCents={offer.priceCents} />}
      <div className="booking-actions">
        {offer.kind === 'lodging' ? (
          // The prototype's primaryCtaHref: the availability section of the landing page with this unit picked.
          <Link className="btn btn-primary" to={{ pathname: '/', search: `?unidade=${encodeURIComponent(offer.id)}`, hash: '#disponibilidade' }}>
            <Icon name="calendar" /><span>Ver datas e reservar</span>
          </Link>
        ) : <OfferPrimaryAction offer={offer} />}
        <WhatsAppAlt />
      </div>
      {isHouse && (
        <button type="button" className="btn btn-ghost" onClick={() => openQuote({ kind: 'lodging', packageId: offer.id })}>
          <Icon name="edit" /><span>Outras datas: pedir orçamento</span>
        </button>
      )}
      {offer.kind === 'event' && (
        <button type="button" className="btn btn-ghost" onClick={() => openQuote({ kind: 'event', packageId: offer.id, guests: eventDefaultGuests(offer.capacity) })}>
          <Icon name="edit" /><span>Pedir orçamento</span>
        </button>
      )}
      {offer.kind === 'event' && <p className="portal-note"><Icon name="clock" /><span>{EVENT_CONTRACT_NOTE}</span></p>}
      <p className="booking-hint">Reserve aqui em poucos passos: a equipe confirma a data e o valor, e o status aparece na sua Área do hóspede.</p>
      <PaymentInfo />
      <DistanceWidget />
    </aside>
  );
}
