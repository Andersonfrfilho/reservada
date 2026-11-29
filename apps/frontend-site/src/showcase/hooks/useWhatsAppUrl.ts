// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSite } from '../../context/SiteContext';
import { resolveSocialUrl } from '../../lib/socialLinks';

// The tenant's WhatsApp from the site settings; `message` becomes the prefilled text of the chat.
export function useWhatsAppUrl(message?: string): string | undefined {
  const state = useSite();
  if (state.status !== 'ready') return undefined;
  const url = resolveSocialUrl('whatsapp', state.site.socialLinks.whatsapp);
  if (url === undefined || message === undefined) return url;
  return `${url}${url.includes('?') ? '&' : '?'}text=${encodeURIComponent(message)}`;
}
