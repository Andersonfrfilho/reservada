// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { BrandIcon } from '../../components/BrandIcon';

const WHATSAPP_LABEL = 'Prefere pelo WhatsApp?';

export function WhatsAppAlt(): ReactNode {
  const url = useWhatsAppUrl();
  if (url === undefined) return null;
  return (
    <a className="icon-button wa-alt" href={url} target="_blank" rel="noreferrer" aria-label={WHATSAPP_LABEL} title={WHATSAPP_LABEL}>
      <BrandIcon brand="whatsapp" />
    </a>
  );
}
