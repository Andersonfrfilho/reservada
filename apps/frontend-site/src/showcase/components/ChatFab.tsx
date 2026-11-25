// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useWhatsAppUrl } from '../hooks/useWhatsAppUrl';
import { Icon } from './Icon';

// The prototype's floating "Fale com a gente" button; in Pacote A it opens the tenant's WhatsApp, no in-page chat.
export function ChatFab(): ReactNode {
  const url = useWhatsAppUrl();
  if (url === undefined) return null;
  return (
    <a className="chat-fab on-dark" href={url} target="_blank" rel="noreferrer" aria-label="Fale com a gente no WhatsApp">
      <Icon name="message" className="icon-lg" />
      <span>Fale com a gente</span>
    </a>
  );
}
