// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { formatDate } from '../lib/format';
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
      <aside className="campaign-strip" aria-label="Cupom de desconto">
        {campaign.capturesLeads ? (
          <button type="button" className="campaign-strip-button" aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
            <Icon name="sparkles" />
            <span>Ganhe {campaign.discountPercent}% de desconto</span>
          </button>
        ) : (
          <span className="campaign-strip-button"><Icon name="sparkles" /><span>{campaign.discountPercent}% de desconto na reserva</span></span>
        )}
        {campaign.validTo !== null && <small>até {formatDate(campaign.validTo)}</small>}
      </aside>
      {isOpen && <CampaignDialog campaign={campaign} onClose={() => setIsOpen(false)} />}
    </>
  );
}
