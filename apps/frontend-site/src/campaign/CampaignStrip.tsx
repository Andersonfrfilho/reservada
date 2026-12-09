// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { RevealHeight } from '../components/RevealHeight';
import { formatIsoDay } from '../i18n/formatters';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { useCampaign, useCampaignDialog } from './CampaignContext';

import '../styles/campaign.css';

// A thin strip above the menu with one button that opens the campaign dialog (the form that gives the code, or the explanation when the discount is automatic);
// nothing renders while no campaign is open.
export function CampaignStrip(): ReactNode {
  const campaign = useCampaign();
  const openDialog = useCampaignDialog();
  if (campaign === undefined) return null;
  return (
    <RevealHeight>
    <aside className="campaign-strip" aria-label={t('campaign.strip.label')}>
      <button type="button" className="campaign-strip-button" aria-haspopup="dialog" onClick={openDialog}>
        <Icon name="sparkles" />
        <span>{t(campaign.capturesLeads ? 'campaign.strip.earn' : 'campaign.strip.onBooking', { percent: campaign.discountPercent })}</span>
      </button>
      {campaign.validTo !== null && <small>{t('campaign.strip.until', { date: formatIsoDay(campaign.validTo) })}</small>}
    </aside>
    </RevealHeight>
  );
}
