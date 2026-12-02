// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { CampaignOfferPrice } from '../../campaign/CampaignOfferPrice';
import { t } from '../../i18n/messages';
import type { Offer } from '../offer.types';
import { AddonsLine } from './AddonsList';
import { CardCarousel } from './CardCarousel';
import { Icon } from './Icon';
import { OfferPrimaryAction } from './OfferPrimaryAction';
import { PillList } from './PillList';
import { WhatsAppAlt } from './WhatsAppAlt';
import { Price } from './Price';

const MAX_CARD_PILLS = 4;

type OfferCardProps = { readonly offer: Offer; readonly variant: 'compact' | 'feature'; readonly isHighlighted?: boolean };

// the prototype renderOfferCard, same markup and classes.
export function OfferCard({ offer, variant, isHighlighted = false }: OfferCardProps): ReactNode {
  const href = `/detalhe?id=${encodeURIComponent(offer.id)}`;
  const price = offer.prices[0];
  return (
    <article className={`offer-card offer-card-${variant}${isHighlighted ? ' is-preferred' : ''}`} id={`pacote-${offer.id}`} data-reveal="">
      <CardCarousel offer={offer} href={href} />
      <div className="offer-body">
        <span className="offer-eyebrow">{offer.eyebrow}</span>
        <h3><Link to={href}>{offer.title}</Link></h3>
        <p className="offer-summary">{offer.summary}</p>
        <PillList pills={offer.pills} maxVisible={MAX_CARD_PILLS} />
        {offer.kind !== 'restaurant' && <AddonsLine offer={offer} />}
        <div className="offer-foot">
          {price !== undefined && (
            <p className="offer-price"><small>{price.label}</small><strong>{price.cents === undefined ? price.value : <Price cents={price.cents} />}</strong><span>{price.note}</span></p>
          )}
          {offer.kind !== 'restaurant' && <CampaignOfferPrice priceCents={offer.priceCents} />}
          <div className="offer-actions">
            <OfferPrimaryAction offer={offer} extraClass="btn-small" />
            <Link className="btn btn-ghost btn-small" to={href}><Icon name="arrow-right" /><span>{t('showcase.offer.details')}</span></Link>
            <WhatsAppAlt />
          </div>
        </div>
      </div>
    </article>
  );
}
