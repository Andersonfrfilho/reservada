// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useBooking } from '../BookingContext';
import type { Offer } from '../offer.types';
import { DistanceWidget } from './DistanceWidget';
import { Icon } from './Icon';
import { OfferPrimaryAction } from './OfferPrimaryAction';
import { PaymentInfo } from './PaymentInfo';
import { WhatsAppAlt } from './WhatsAppAlt';

const EVENT_CONTRACT_NOTE = 'A data fica confirmada com o sinal pago e o contrato assinado: a equipe envia o contrato pelo WhatsApp.';

// docs/preview/assets/detail.js bookingHtml.
export function BookingBox({ offer }: { readonly offer: Offer }): ReactNode {
  const { openBooking } = useBooking();
  const isHouse = offer.kind === 'lodging' && offer.eyebrow === 'Casa inteira';
  return (
    <aside className="booking-box" aria-label="Valores e reserva">
      <ul className="price-list">
        {offer.prices.map((price) => (
          <li key={`${price.label}-${price.value}`}><span>{price.label}<small>{price.note}</small></span><strong>{price.value}</strong></li>
        ))}
      </ul>
      <div className="booking-actions">
        <OfferPrimaryAction offer={offer} {...(offer.kind === 'lodging' ? { label: 'Ver datas e reservar' } : {})} />
        <WhatsAppAlt />
      </div>
      {isHouse && (
        <button type="button" className="btn btn-ghost" onClick={() => openBooking({ kind: 'lodging', packageId: offer.id })}>
          <Icon name="edit" /><span>Outras datas: pedir orçamento</span>
        </button>
      )}
      {offer.kind === 'event' && <p className="portal-note"><Icon name="clock" /><span>{EVENT_CONTRACT_NOTE}</span></p>}
      <p className="booking-hint">Reserve aqui em poucos passos — ou fale com a gente no WhatsApp.</p>
      <PaymentInfo variant="compact" />
      <DistanceWidget />
    </aside>
  );
}
