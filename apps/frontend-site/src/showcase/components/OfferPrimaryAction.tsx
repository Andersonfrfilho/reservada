// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useBooking } from '../BookingContext';
import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import type { Offer } from '../offer.types';
import { defaultStay, toIso } from '../stayDates';
import { Icon } from './Icon';

type OfferPrimaryActionProps = { readonly offer: Offer; readonly extraClass?: string; readonly label?: string };

// docs/preview/assets/portal-actions.js offerPrimaryAction: lodging "Reservar", event "Reservar data", restaurant
// "Reservar mesa". Pacote A: the first two open the pre-reservation dialog, the restaurant goes to WhatsApp.
export function OfferPrimaryAction({ offer, extraClass, label }: OfferPrimaryActionProps): ReactNode {
  const { openBooking } = useBooking();
  const whatsAppUrl = useWhatsAppUrl();
  const className = extraClass === undefined ? 'btn btn-primary' : `btn btn-primary ${extraClass}`;
  if (offer.kind === 'restaurant') {
    return (
      <a className={className} href={whatsAppUrl} target="_blank" rel="noreferrer"><Icon name="utensils" /><span>{label ?? 'Reservar mesa'}</span></a>
    );
  }

  function handleClick(): void {
    const stay = defaultStay();
    const isLodging = offer.kind === 'lodging';
    openBooking({
      kind: isLodging ? 'lodging' : 'event', packageId: offer.id,
      ...(isLodging && stay.checkIn !== undefined && stay.checkOut !== undefined ? { checkIn: toIso(stay.checkIn), checkOut: toIso(stay.checkOut) } : {}),
      guests: isLodging ? stay.adults : Math.max(offer.capacity, 1),
    });
  }

  return (
    <button type="button" className={className} onClick={handleClick}>
      <Icon name="calendar" /><span>{label ?? (offer.kind === 'lodging' ? 'Reservar' : 'Reservar data')}</span>
    </button>
  );
}
