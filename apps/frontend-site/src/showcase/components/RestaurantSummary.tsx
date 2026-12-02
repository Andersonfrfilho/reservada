// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import type { Offer } from '../offer.types';
import { Icon } from './Icon';
import { OfferPrimaryAction } from './OfferPrimaryAction';

const MAXIMUM_SIDEBAR_ITEMS = 3;

function SummaryGroup({ title, items }: { readonly title: string; readonly items: Offer['schedule'] }): ReactNode {
  if (items.length === 0) return null;
  return (
    <div className="summary-group">
      <h3>{title}</h3>
      <ul className="summary-list">{items.map((entry) => <li key={entry.label}><Icon name={entry.icon} /><span>{entry.label}</span></li>)}</ul>
    </div>
  );
}

// The side box shows the first three highlights the company wrote (Site > Restaurante, in that order); with none, its hours and details.
export function RestaurantSummary({ offer }: { readonly offer: Offer }): ReactNode {
  const highlights = offer.pills.slice(0, MAXIMUM_SIDEBAR_ITEMS);
  return (
    <aside className="booking-box restaurant-summary" aria-label={t('offers.restaurant.summaryLabel')}>
      {highlights.length > 0 ? <SummaryGroup title={t('offers.restaurant.highlights')} items={highlights} /> : (
        <>
          <SummaryGroup title={t('offers.restaurant.hours')} items={offer.schedule} />
          <SummaryGroup title={t('offers.restaurant.information')} items={offer.amenities} />
        </>
      )}
      <div className="booking-actions"><OfferPrimaryAction offer={offer} /></div>
    </aside>
  );
}
