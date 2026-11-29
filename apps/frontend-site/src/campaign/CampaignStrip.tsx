// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { formatIsoDay } from '../i18n/formatters';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { CampaignDialog } from './CampaignDialog';
import { useCampaign } from './CampaignContext';

import '../styles/campaign.css';

// A thin strip above the menu with one button; nothing renders while no campaign is open.
export function CampaignStrip(): ReactNode {
  const campaign = useCampaign();
  const [isOpen, setIsOpen] = useState(false);
  if (campaign === undefined) return null;
  return (
    <>
      <aside className="campaign-strip" aria-label={t('campaign.strip.label')}>
        {campaign.capturesLeads ? (
          <button type="button" className="campaign-strip-button" aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
            <Icon name="sparkles" />
            <span>{t('campaign.strip.earn', { percent: campaign.discountPercent })}</span>
          </button>
        ) : (
          <span className="campaign-strip-button"><Icon name="sparkles" /><span>{t('campaign.strip.onBooking', { percent: campaign.discountPercent })}</span></span>
        )}
        {campaign.validTo !== null && <small>{t('campaign.strip.until', { date: formatIsoDay(campaign.validTo) })}</small>}
      </aside>
      {isOpen && <CampaignDialog campaign={campaign} onClose={() => setIsOpen(false)} />}
    </>
  );
}
