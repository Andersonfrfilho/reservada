// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSettings } from '@/infra/database/schema';

type SwitchSettings = Pick<SiteSettings, 'welcomeSurprise' | 'guestNotifications'>;

// The welcome-surprise questions (occasion, birthday, likes) are asked unless the company turned them off.
export function isWelcomeSurpriseEnabled(settings: SwitchSettings): boolean {
  return settings.welcomeSurprise?.isEnabled !== false;
}

// The WhatsApp summary of a request that arrived from the site is sent unless the company turned it off.
export function isSiteRequestWhatsAppEnabled(settings: SwitchSettings): boolean {
  return settings.guestNotifications?.isSiteRequestWhatsAppEnabled !== false;
}
