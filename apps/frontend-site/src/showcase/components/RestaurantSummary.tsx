// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Offer } from '../offer.types';
import { Icon } from './Icon';
import { OfferPrimaryAction } from './OfferPrimaryAction';

function SummaryGroup({ title, items }: { readonly title: string; readonly items: Offer['schedule'] }): ReactNode {
  if (items.length === 0) return null;
  return (
    <div className="summary-group">
      <h3>{title}</h3>
      <ul className="summary-list">{items.map((entry) => <li key={entry.label}><Icon name={entry.icon} /><span>{entry.label}</span></li>)}</ul>
    </div>
  );
}

export function RestaurantSummary({ offer }: { readonly offer: Offer }): ReactNode {
  return (
    <aside className="booking-box restaurant-summary" aria-label="Horários e reserva">
      <SummaryGroup title="Horários" items={offer.schedule} />
      <SummaryGroup title="Informações" items={offer.amenities} />
      <div className="booking-actions"><OfferPrimaryAction offer={offer} /></div>
    </aside>
  );
}
