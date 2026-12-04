// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { useIsSiteChatEnabled, useSite } from '../../context/SiteContext';
import { useFabPeekSchedule } from '../hooks/useFabPeekSchedule';
import { trackWhatsAppClick } from '../../lib/tracking';
import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { BrandIcon } from '../../components/BrandIcon';
import { FabPeek } from './FabPeek';

// The page's floating WhatsApp entry point; only drawn when the company has a WhatsApp configured and the site chat is off
// (with the chat on, the chat button takes its place; the WhatsApp links in the footer and contact blocks stay).
export function WhatsAppFab(): ReactNode {
  const url = useWhatsAppUrl();
  const state = useSite();
  const site = state.status === 'ready' ? state.site : undefined;
  const isPeekEnabled = site?.assistant?.isFabPeekEnabled ?? true;
  const figureUrl = isPeekEnabled ? (site?.brand.assistantFigureUrl ?? undefined) : undefined;
  const isChatEnabled = useIsSiteChatEnabled();
  const isAutoPeeking = useFabPeekSchedule({ hasFigure: figureUrl !== undefined, isEnabled: isPeekEnabled && !isChatEnabled });
  if (url === undefined || isChatEnabled) return null;
  return (
    <a className="whatsapp-fab on-dark" href={url} onClick={trackWhatsAppClick} target="_blank" rel="noreferrer" aria-label={t('offers.whatsAppFab')} data-testid="whatsapp-fab" data-peek={isAutoPeeking ? 'auto' : undefined}>
      <FabPeek figureUrl={figureUrl} assistantName={site?.assistant?.name ?? ''} />
      <BrandIcon brand="whatsapp" className="icon-lg" />
      <span>WhatsApp</span>
    </a>
  );
}
