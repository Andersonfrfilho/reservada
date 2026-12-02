// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type CookieConsentChoice = 'accepted' | 'declined' | 'unset';

// Nothing is loaded before the visitor says yes: "unset" (banner still open) and "declined" both keep every tag off.
export function isTrackingAllowed(consent: CookieConsentChoice): boolean {
  return consent === 'accepted';
}
