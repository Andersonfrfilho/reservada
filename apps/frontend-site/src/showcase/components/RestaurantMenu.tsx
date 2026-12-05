// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import type { OfferMenuSection } from '../offer.types';
import { Icon } from './Icon';
import { Price } from './Price';
import { SectionNote } from './SectionNote';
import { sectionNotesOf } from '../menuSectionNotes';

export function RestaurantMenu({ sections }: { readonly sections: readonly OfferMenuSection[] }): ReactNode {
  if (sections.length === 0) {
    return <section className="detail-card"><h2><Icon name="utensils" />{t('offers.restaurant.menuTitle')}</h2><p className="menu-empty">{t('offers.restaurant.menuEmpty')}</p></section>;
  }
  return (
    <>
      {sections.map((section) => (
        <section key={section.name} className="detail-card menu-section" data-reveal="">
          <h2><Icon name="utensils" />{section.name}</h2>
          <SectionNote text={sectionNotesOf(section.items).intro} />
          <ul className="menu-list">
            {section.items.map((dish) => (
              <li key={dish.id}>
                <span className="menu-dish"><strong>{dish.name}</strong>{dish.serves > 0 && <small className="menu-serves">{t('common.menuSides.serves', { count: dish.serves })}</small>}{dish.description !== '' && <small>{dish.description}</small>}{dish.accompaniments !== '' && <small className="menu-accompaniments">{t('offers.restaurant.accompanies', { items: dish.accompaniments })}</small>}</span>
                <span className={dish.isSoldWithDish ? 'menu-price is-included' : 'menu-price'}>{dish.isSoldWithDish ? t('common.menuSides.included') : <Price cents={dish.priceCents} />}</span>
              </li>
            ))}
          </ul>
          <SectionNote text={sectionNotesOf(section.items).footer} />
        </section>
      ))}
    </>
  );
}
