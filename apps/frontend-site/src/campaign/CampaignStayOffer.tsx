// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../i18n/messages';
import { Price } from '../showcase/components/Price';
import { formatBrl } from '../showcase/buildOffers';
import { addDays, formatDayMonth } from '../showcase/stayDates';
import { useCampaign } from './CampaignContext';
import { buildCampaignStayOffer } from './campaignOffer';

import '../styles/campaign.css';

type CampaignStayOfferProps = {
  readonly stayCents: number | undefined;
  readonly nights: number | undefined;
  readonly checkIn: Date;
};

// The open campaign on the stay the visitor picked: dates and nights, full price struck, discounted price and the saving.
export function CampaignStayOffer({ stayCents, nights, checkIn }: CampaignStayOfferProps): ReactNode {
  const offer = buildCampaignStayOffer({ campaign: useCampaign(), stayCents });
  if (offer === undefined) return null;
  const condition = offer.period === '' ? offer.condition : `${offer.condition} · ${offer.period}`;
  return (
    <div className="campaign-stay" role="note">
      <p className="campaign-stay-head">
        <span className="campaign-offer-badge">-{offer.percent}%</span>
        <span className="campaign-stay-title">{offer.title}</span>
      </p>
      {nights !== undefined && (
        <p className="campaign-stay-dates">
          {t('campaign.stay.dates', { from: formatDayMonth(checkIn), to: formatDayMonth(addDays(checkIn, nights)) })}
          <span className="campaign-stay-nights">{t('campaign.stay.nights', { nights })}</span>
        </p>
      )}
      <p className="campaign-stay-prices">
        <s aria-label={t('campaign.stay.fullPrice', { price: formatBrl(offer.fromCents) })}>{formatBrl(offer.fromCents)}</s>
        <strong>{nights === undefined && <small>{t('campaign.stay.fromPrefix')} </small>}<Price cents={offer.toCents} /></strong>
      </p>
      <p className="campaign-stay-save">{t('campaign.stay.save', { amount: formatBrl(offer.savedCents) })}</p>
      <p className="campaign-stay-condition">{condition}</p>
    </div>
  );
}
