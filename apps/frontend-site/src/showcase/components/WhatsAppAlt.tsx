// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { trackWhatsAppClick } from '../../lib/tracking';
import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { BrandIcon } from '../../components/BrandIcon';

export function WhatsAppAlt(): ReactNode {
  const url = useWhatsAppUrl();
  if (url === undefined) return null;
  const label = t('offers.whatsAppAlt');
  return (
    <a className="icon-button wa-alt" href={url} onClick={trackWhatsAppClick} target="_blank" rel="noreferrer" aria-label={label} title={label}>
      <BrandIcon brand="whatsapp" />
    </a>
  );
}
