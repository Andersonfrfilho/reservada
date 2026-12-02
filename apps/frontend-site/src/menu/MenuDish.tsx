// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../i18n/messages';
import { PhotoImage } from '../showcase/components/PhotoImage';
import type { OfferMenuItem } from '../showcase/offer.types';
import { Price } from '../showcase/components/Price';

type MenuDishProps = { readonly dish: OfferMenuItem; readonly hasPhotoColumn: boolean };

export function MenuDish({ dish, hasPhotoColumn }: MenuDishProps): ReactNode {
  return (
    <li className={hasPhotoColumn ? 'table-menu-dish has-photo' : 'table-menu-dish'}>
      {hasPhotoColumn ? <div className="table-menu-dish-photo"><PhotoImage src={dish.photoUrl ?? undefined} alt={dish.name} loading="lazy" decoding="async" fallbackIcon="utensils" /></div> : null}
      <div className="table-menu-dish-text">
        <strong>{dish.name}</strong>
        {dish.description !== '' && <p>{dish.description}</p>}
        {dish.accompaniments !== '' && <p className="table-menu-accompaniments">{t('menu.accompanies', { items: dish.accompaniments })}</p>}
      </div>
      <span className={dish.isSoldWithDish ? 'table-menu-price is-included' : 'table-menu-price'}>{dish.isSoldWithDish ? t('common.menuSides.included') : dish.priceCents > 0 ? <Price cents={dish.priceCents} /> : t('menu.onRequest')}</span>
    </li>
  );
}
