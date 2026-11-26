// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { Icon } from './Icon';

const WHATSAPP_LABEL = 'Prefere pelo WhatsApp?';

export function WhatsAppAlt({ isLight = false }: { readonly isLight?: boolean }): ReactNode {
  const url = useWhatsAppUrl();
  if (url === undefined) return null;
  return (
    <a className={isLight ? 'icon-button wa-alt is-light' : 'icon-button wa-alt'} href={url} target="_blank" rel="noreferrer" aria-label={WHATSAPP_LABEL} title={WHATSAPP_LABEL}>
      <Icon name="whatsapp" />
    </a>
  );
}
