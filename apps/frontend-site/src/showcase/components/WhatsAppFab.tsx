// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { BrandIcon } from '../../components/BrandIcon';

// The page's single WhatsApp entry point; only drawn when the company has a WhatsApp configured.
export function WhatsAppFab(): ReactNode {
  const url = useWhatsAppUrl();
  if (url === undefined) return null;
  return (
    <a className="whatsapp-fab on-dark" href={url} target="_blank" rel="noreferrer" aria-label={t('offers.whatsAppFab')} data-testid="whatsapp-fab">
      <BrandIcon brand="whatsapp" className="icon-lg" />
      <span>WhatsApp</span>
    </a>
  );
}
