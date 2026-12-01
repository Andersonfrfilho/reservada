// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PublicCampaign } from '../api/types';
import { formatIsoDay } from '../i18n/formatters';
import { t } from '../i18n/messages';

export type CampaignOfferLine = {
  readonly percent: number;
  readonly fromCents: number;
  readonly toCents: number;
  readonly period: string;
  readonly condition: string;
};

// Same rounding as the booking (the server recomputes it): the card never promises a cent the reservation will not give.
export function discountedCents(params: { readonly priceCents: number; readonly discountPercent: number }): number {
  return Math.round(params.priceCents * (100 - params.discountPercent) / 100);
}

function describePeriod(campaign: PublicCampaign): string {
  if (campaign.validFrom !== null && campaign.validTo !== null) return t('campaign.offer.periodRange', { from: formatIsoDay(campaign.validFrom), to: formatIsoDay(campaign.validTo) });
  if (campaign.validTo !== null) return t('campaign.offer.periodUntil', { date: formatIsoDay(campaign.validTo) });
  if (campaign.validFrom !== null) return t('campaign.offer.periodFrom', { date: formatIsoDay(campaign.validFrom) });
  return '';
}

// The open campaign advertised on a package: "-20%, de R$ 2.100 por R$ 1.680, até 31/12"; undefined when the package has no price to discount.
export function buildCampaignOfferLine(params: { readonly campaign: PublicCampaign | undefined; readonly priceCents: number | undefined }): CampaignOfferLine | undefined {
  const { campaign, priceCents } = params;
  if (campaign === undefined || priceCents === undefined || priceCents <= 0) return undefined;
  return {
    percent: campaign.discountPercent, fromCents: priceCents, toCents: discountedCents({ priceCents, discountPercent: campaign.discountPercent }), period: describePeriod(campaign),
    condition: t(campaign.isAutomatic ? 'campaign.offer.automatic' : 'campaign.offer.withCoupon'),
  };
}

export type CampaignStayOffer = CampaignOfferLine & { readonly title: string; readonly savedCents: number };

// The campaign over the price of the dates the visitor picked (3 nights from Thursday: R$ 6.750 → R$ 5.400), never the package list price.
export function buildCampaignStayOffer(params: { readonly campaign: PublicCampaign | undefined; readonly stayCents: number | undefined }): CampaignStayOffer | undefined {
  const line = buildCampaignOfferLine({ campaign: params.campaign, priceCents: params.stayCents });
  if (line === undefined || params.campaign === undefined) return undefined;
  return { ...line, title: params.campaign.title, savedCents: line.fromCents - line.toCents };
}
