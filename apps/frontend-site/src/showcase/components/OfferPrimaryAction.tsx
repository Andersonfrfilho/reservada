// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useIsTableBookingPublic } from '../../context/SiteContext';

import { t } from '../../i18n/messages';
import { useBooking } from '../BookingContext';
import type { Offer } from '../offer.types';
import { defaultStay, toIso } from '../stayDates';
import { eventDefaultGuests } from '../../lib/party';
import { Icon } from './Icon';
import { RestaurantContactButton } from './RestaurantContactButton';

type OfferPrimaryActionProps = { readonly offer: Offer; readonly extraClass?: string; readonly label?: string };

// the prototype offerPrimaryAction: lodging "Reservar", event "Reservar data", restaurant
// "Reservar mesa". Pacote A: the first two open the pre-reservation dialog, the restaurant opens the table booking dialog.
export function OfferPrimaryAction({ offer, extraClass, label }: OfferPrimaryActionProps): ReactNode {
  const { openBooking, openTable } = useBooking();
  const isTableBookingPublic = useIsTableBookingPublic();
  const className = extraClass === undefined ? 'btn btn-primary' : `btn btn-primary ${extraClass}`;
  if (offer.kind === 'restaurant' && !isTableBookingPublic) {
    return <RestaurantContactButton className={className} />;
  }
  if (offer.kind === 'restaurant') {
    return (
      <button type="button" className={className} onClick={openTable}><Icon name="utensils" /><span>{label ?? t('showcase.offer.bookTable')}</span></button>
    );
  }

  function handleClick(): void {
    const stay = defaultStay();
    const isLodging = offer.kind === 'lodging';
    openBooking({
      kind: isLodging ? 'lodging' : 'event', packageId: offer.id,
      ...(isLodging && stay.checkIn !== undefined && stay.checkOut !== undefined ? { checkIn: toIso(stay.checkIn), checkOut: toIso(stay.checkOut) } : {}),
      guests: isLodging ? stay.adults : eventDefaultGuests(offer.capacity),
    });
  }

  return (
    <button type="button" className={className} onClick={handleClick}>
      <Icon name="calendar" /><span>{label ?? (offer.kind === 'lodging' ? t('showcase.offer.book') : t('showcase.offer.bookDate'))}</span>
    </button>
  );
}
