// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useSite } from '../../context/SiteContext';
import { useAttributionCode } from '../../hooks/useAttributionCode';
import { resolveSocialUrl } from '../../lib/socialLinks';
import { appendWhatsAppText, buildWhatsAppText } from '../../lib/whatsappText';

// The tenant's WhatsApp from the site settings; `message` becomes the prefilled text of the chat.
export function useWhatsAppUrl(message?: string): string | undefined {
  const state = useSite();
  const code = useAttributionCode();
  if (state.status !== 'ready') return undefined;
  const url = resolveSocialUrl('whatsapp', state.site.socialLinks.whatsapp);
  return url === undefined ? undefined : appendWhatsAppText(url, buildWhatsAppText({ message, code }));
}
