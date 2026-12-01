// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { PublicCampaign } from '../api/types';
import { buildCampaignOfferLine, buildCampaignStayOffer } from './campaignOffer';

const CAMPAIGN: PublicCampaign = { title: 'Inauguração', text: '', discountPercent: 20, validFrom: '2026-12-01', validTo: '2026-12-31', isAutomatic: false, terms: '', capturesLeads: true };

describe('the campaign advertised on a package', () => {
  test('from the list price to the discounted one, with the period and the coupon condition', () => {
    expect(buildCampaignOfferLine({ campaign: CAMPAIGN, priceCents: 210_000 })).toEqual({
      percent: 20, fromCents: 210_000, toCents: 168_000, period: 'de 01/12/2026 a 31/12/2026', condition: 'com o seu cupom, na reserva',
    });
  });

  test('an automatic campaign says the discount is applied; an open end reads "até"', () => {
    const line = buildCampaignOfferLine({ campaign: { ...CAMPAIGN, isAutomatic: true, validFrom: null }, priceCents: 100_000 });
    expect(line).toMatchObject({ period: 'até 31/12/2026', condition: 'desconto aplicado na reserva' });
  });

  test('no campaign, no price or a zero price show nothing; the cents follow the booking rounding', () => {
    expect(buildCampaignOfferLine({ campaign: undefined, priceCents: 1000 })).toBeUndefined();
    expect(buildCampaignOfferLine({ campaign: CAMPAIGN, priceCents: undefined })).toBeUndefined();
    expect(buildCampaignOfferLine({ campaign: CAMPAIGN, priceCents: 0 })).toBeUndefined();
    expect(buildCampaignOfferLine({ campaign: { ...CAMPAIGN, discountPercent: 15 }, priceCents: 33_333 })?.toCents).toBe(28_333);
  });
});

describe('the campaign over the stay the visitor picked', () => {
  test('discounts the price of those dates and says how much is saved', () => {
    expect(buildCampaignStayOffer({ campaign: CAMPAIGN, stayCents: 675_000 })).toMatchObject({ fromCents: 675_000, toCents: 540_000, savedCents: 135_000, title: 'Inauguração' });
  });

  test('no campaign or no stay price shows nothing', () => {
    expect(buildCampaignStayOffer({ campaign: undefined, stayCents: 675_000 })).toBeUndefined();
    expect(buildCampaignStayOffer({ campaign: CAMPAIGN, stayCents: undefined })).toBeUndefined();
  });
});
