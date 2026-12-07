// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { PhotoImage } from '../showcase/components/PhotoImage';
import type { OfferMenuItem } from '../showcase/offer.types';
import { Price } from '../showcase/components/Price';

type MenuDishProps = { readonly dish: OfferMenuItem; readonly hasPhotoColumn: boolean };

// Past this many characters (description + sides) the dish takes the whole row on large screens instead of half of it.
const LONG_DISH_CHARACTERS = 220;

export function MenuDish({ dish, hasPhotoColumn }: MenuDishProps): ReactNode {
  const isLong = dish.description.length + dish.accompaniments.length > LONG_DISH_CHARACTERS;
  const className = ['table-menu-dish', hasPhotoColumn ? 'has-photo' : '', isLong ? 'is-long' : ''].filter(Boolean).join(' ');
  return (
    <li className={className}>
      {hasPhotoColumn ? <div className="table-menu-dish-photo"><PhotoImage src={dish.photoUrl ?? undefined} alt={dish.name} loading="lazy" decoding="async" fallbackIcon="utensils" /></div> : null}
      <div className="table-menu-dish-text">
        <strong>{dish.name}</strong>
        {dish.serves > 0 && <span className="table-menu-serves"><Icon name="users" />{t('common.menuSides.serves', { count: dish.serves })}</span>}
        {dish.description !== '' && <p>{dish.description}</p>}
        {dish.accompaniments !== '' && <p className="table-menu-accompaniments">{t('menu.accompanies', { items: dish.accompaniments })}</p>}
      </div>
      <span className={dish.isSoldWithDish ? 'table-menu-price is-included' : 'table-menu-price'}>{dish.isSoldWithDish ? t('common.menuSides.included') : dish.priceCents > 0 ? <Price cents={dish.priceCents} /> : t('menu.onRequest')}</span>
    </li>
  );
}
