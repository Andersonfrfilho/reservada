// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSite } from '../../context/SiteContext';
import { resolveSocialUrl } from '../../lib/socialLinks';

// The tenant's WhatsApp from the site settings; the prototype's in-page chat is Pacote B.
export function useWhatsAppUrl(): string | undefined {
  const state = useSite();
  if (state.status !== 'ready') return undefined;
  return resolveSocialUrl('whatsapp', state.site.socialLinks.whatsapp);
}
