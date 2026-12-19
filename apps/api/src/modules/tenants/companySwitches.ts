// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSettings } from '@/infra/database/schema';

type SwitchSettings = Pick<SiteSettings, 'welcomeSurprise' | 'guestNotifications' | 'packageChoice' | 'siteChat' | 'orderPayment' | 'guestGoogleCalendar'>;

// The welcome-surprise questions (occasion, birthday, likes) are asked unless the company turned them off.
export function isWelcomeSurpriseEnabled(settings: SwitchSettings): boolean {
  return settings.welcomeSurprise?.isEnabled !== false;
}

// The WhatsApp summary of a request that arrived from the site is sent unless the company turned it off.
export function isSiteRequestWhatsAppEnabled(settings: SwitchSettings): boolean {
  return settings.guestNotifications?.isSiteRequestWhatsAppEnabled !== false;
}

// The guest may leave the package undecided ("Ainda não sei") unless the company turned it off.
export function isUndecidedPackageAllowed(settings: SwitchSettings): boolean {
  return settings.packageChoice?.isUndecidedAllowed !== false;
}

// The chat with the robot on the site and in the guest area is off until the company turns it on (Empresa > Reservas).
export function isSiteChatEnabled(settings: SwitchSettings): boolean {
  return settings.siteChat?.isEnabled === true;
}

// The guest may pay an advance dish order online unless the company turned it off (it also needs the payment gateway ready).
export function isOrderPaymentEnabled(settings: SwitchSettings): boolean {
  return settings.orderPayment?.isEnabled !== false;
}

// The guest may connect their own Google Agenda only when the company turned it on (off by default).
export function isGuestGoogleCalendarEnabled(settings: SwitchSettings): boolean {
  return settings.guestGoogleCalendar?.isEnabled === true;
}
