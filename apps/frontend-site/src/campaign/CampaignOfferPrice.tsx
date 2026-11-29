// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { tNodes } from '../i18n/tNodes';
import { formatBrl } from '../showcase/buildOffers';
import { useCampaign } from './CampaignContext';
import { buildCampaignOfferLine } from './campaignOffer';

import '../styles/campaign.css';
import { Price } from '../showcase/components/Price';

type CampaignOfferPriceProps = { readonly priceCents: number | undefined };

// Advertises the open campaign on a package card or detail; nothing renders without a campaign or a price.
export function CampaignOfferPrice({ priceCents }: CampaignOfferPriceProps): ReactNode {
  const line = buildCampaignOfferLine({ campaign: useCampaign(), priceCents });
  if (line === undefined) return null;
  return (
    <p className="campaign-offer" role="note">
      <span className="campaign-offer-badge">-{line.percent}%</span>
      <span className="campaign-offer-text">
        {tNodes('campaign.offerLine', { from: <s>{formatBrl(line.fromCents)}</s>, to: <strong><Price cents={line.toCents} /></strong> })}
        <small>{line.period === '' ? line.condition : `${line.period} · ${line.condition}`}</small>
      </span>
    </p>
  );
}
